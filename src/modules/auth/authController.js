const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const pool = require("../../config/database");
const crypto = require("crypto");

const register = async (req, res) => {
  try {
    let { email, phone, password, fullName } = req.body || {};
    if(email!==undefined&&email!==null){if(typeof email!=='string'||email.trim().length>255||!/^\S+@\S+\.\S+$/.test(email.trim()))return res.status(400).json({message:'Email không hợp lệ'});email=email.trim().toLowerCase();}
    if(phone!==undefined&&phone!==null){if(typeof phone!=='string'||!/^\+?\d{8,15}$/.test(phone.trim()))return res.status(400).json({message:'SĐT không hợp lệ'});phone=phone.trim();}
    if(fullName!=null&&(typeof fullName!=='string'||!fullName.trim()||fullName.length>100))return res.status(400).json({message:'Tên không hợp lệ'});

    if (!email && !phone) {
      return res.status(400).json({
        message: "Email hoặc số điện thoại là bắt buộc",
      });
    }

    if (typeof password!=='string' || password.length < 6 || Buffer.byteLength(password)>72) {
      return res.status(400).json({
        message: "Mật khẩu phải có ít nhất 6 ký tự",
      });
    }

    const existingUser = await pool.query(
      "SELECT id FROM users WHERE LOWER(email) = LOWER($1) OR phone = $2",
      [email || null, phone || null],
    );

    if (existingUser.rows.length > 0) {
      return res.status(409).json({
        message: "Email hoặc số điện thoại đã được sử dụng",
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const result = await pool.query(
      `INSERT INTO users (email, phone, password_hash, full_name)
       VALUES ($1, $2, $3, $4)
       RETURNING id, email, phone, full_name, role, status, created_at`,
      [email || null, phone || null, passwordHash, fullName || null],
    );

    return res.status(201).json({
      message: "Đăng ký thành công",
      user: result.rows[0],
    });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({ message: "Email hoặc số điện thoại đã được sử dụng" });
    }
    console.error(error.message);

    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

const login = async (req, res) => {
  try {
    const { identifier, password } = req.body || {};

    if (typeof identifier!=='string'||!identifier || typeof password!=='string'||!password||Buffer.byteLength(password)>72) {
      return res.status(400).json({
        message: "Vui lòng nhập email/số điện thoại và mật khẩu",
      });
    }

    const result = await pool.query(
      "SELECT * FROM users WHERE LOWER(email) = LOWER($1) OR phone = $1",
      [identifier],
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        message: "Thông tin đăng nhập không đúng",
      });
    }

    const user = result.rows[0];

    if (user.status !== "ACTIVE") {
      return res.status(403).json({
        message: "Tài khoản không hoạt động",
      });
    }

    const isPasswordCorrect = await bcrypt.compare(
      password,
      user.password_hash,
    );

    if (!isPasswordCorrect) {
      return res.status(401).json({
        message: "Thông tin đăng nhập không đúng",
      });
    }

    if (req.app.locals.requiredRole && user.role !== req.app.locals.requiredRole) {
      return res.status(403).json({
        message: "Tài khoản không có quyền đăng nhập cổng này",
      });
    }

    const accessTokenPayload = {
      userId:user.id,role:user.role,ver:user.token_version,
    };
    const refreshToken = crypto.randomBytes(64).toString("hex");

    const refreshTokenHash = crypto
      .createHash("sha256")
      .update(refreshToken)
      .digest("hex");

    const session=await pool.query(
      `INSERT INTO refresh_tokens (user_id, token_hash, expires_at,device_name,user_agent,last_used_at,token_version)
      VALUES ($1, $2, NOW() + INTERVAL '7 days',$3,$4,NOW(),$5) RETURNING id`,
      [user.id,refreshTokenHash,typeof req.body.deviceName==='string'?req.body.deviceName.trim().slice(0,150):null,(req.get('user-agent')||'').slice(0,500),user.token_version]);
    const accessToken=jwt.sign({...accessTokenPayload,sid:session.rows[0].id},process.env.JWT_ACCESS_SECRET,{expiresIn:process.env.JWT_ACCESS_EXPIRES_IN||'15m'});

    return res.json({
      message: "Đăng nhập thành công",
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        fullName: user.full_name,
        role: user.role,
      },
    });
  } catch (error) {
    console.error(error.message);

    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

const refreshAccessToken = async (req, res) => {
  try {
    const { refreshToken } = req.body || {};

    if (typeof refreshToken!=='string'||!refreshToken) {
      return res.status(400).json({
        message: "Refresh token là bắt buộc",
      });
    }

    const tokenHash = crypto
      .createHash("sha256")
      .update(refreshToken)
      .digest("hex");

    const result = await pool.query(
      `SELECT rt.id,rt.user_id, u.role,u.token_version
       FROM refresh_tokens rt
       JOIN users u ON u.id = rt.user_id
       WHERE rt.token_hash = $1
         AND rt.revoked_at IS NULL
          AND rt.expires_at > NOW()
          AND rt.token_version=u.token_version
          AND u.status = 'ACTIVE'`,
      [tokenHash],
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        message: "Refresh token không hợp lệ hoặc đã hết hạn",
      });
    }

    const user = result.rows[0];

    if (req.app.locals.requiredRole && user.role !== req.app.locals.requiredRole) {
      return res.status(403).json({
        message: "Refresh token không thuộc tài khoản được phép dùng cổng này",
      });
    }

    const accessToken = jwt.sign(
      {
        userId: user.user_id,
        role: user.role,
        sid: user.id, ver:user.token_version,
      },
      process.env.JWT_ACCESS_SECRET,
      {
        expiresIn: process.env.JWT_ACCESS_EXPIRES_IN||'15m',
      },
    );

    await pool.query('UPDATE refresh_tokens SET last_used_at=NOW() WHERE id=$1',[user.id]);
    return res.json({accessToken});
  } catch (error) {
    console.error(error.message);

    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

const logout = async (req, res) => {
  try {
    const { refreshToken } = req.body || {};

    if (typeof refreshToken!=='string'||!refreshToken) {
      return res.status(400).json({
        message: "Refresh token là bắt buộc",
      });
    }

    const tokenHash = crypto
      .createHash("sha256")
      .update(refreshToken)
      .digest("hex");

    await pool.query(
      `UPDATE refresh_tokens rt
       SET revoked_at = NOW()
       FROM users u
       WHERE rt.user_id = u.id
         AND rt.token_hash = $1
         AND rt.revoked_at IS NULL
         AND ($2::text IS NULL OR u.role = $2)`,
      [tokenHash, req.app.locals.requiredRole || null],
    );

    return res.json({
      message: "Đăng xuất thành công",
    });
  } catch (error) {
    console.error(error.message);

    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};

    if (typeof currentPassword!=='string'||typeof newPassword!=='string'||!currentPassword || !newPassword) {
      return res.status(400).json({
        message: "Vui lòng nhập mật khẩu hiện tại và mật khẩu mới",
      });
    }

    if (newPassword.length < 6||Buffer.byteLength(newPassword)>72) {
      return res.status(400).json({
        message: "Mật khẩu mới phải có ít nhất 6 ký tự",
      });
    }

    const result = await pool.query(
      "SELECT password_hash FROM users WHERE id = $1",
      [req.user.userId],
    );

    const user = result.rows[0];

    const isPasswordCorrect = await bcrypt.compare(
      currentPassword,
      user.password_hash,
    );

    if (!isPasswordCorrect) {
      return res.status(401).json({
        message: "Mật khẩu hiện tại không đúng",
      });
    }

    const newPasswordHash = await bcrypt.hash(newPassword, 10);

    await require('../../shared/http/requestHelpers').transaction(async client=>{
    const current=await client.query('SELECT password_hash FROM users WHERE id=$1 FOR UPDATE',[req.user.userId]);
    if(current.rows[0].password_hash!==user.password_hash)throw Object.assign(new Error('Mật khẩu đã thay đổi, thử lại'),{status:409});
    await client.query(
      `UPDATE users
        SET password_hash = $1, token_version=token_version+1,updated_at = NOW()
       WHERE id = $2`,
      [newPasswordHash, req.user.userId],
    );
    await client.query('UPDATE refresh_tokens SET revoked_at=COALESCE(revoked_at,NOW()) WHERE user_id=$1',[req.user.userId]);
    });

    return res.json({
      message: "Đổi mật khẩu thành công, vui lòng đăng nhập lại",
    });
  } catch (error) {
    console.error(error.message);

    return res.status(error.status||500).json({message:error.status?error.message:"Lỗi máy chủ"});
  }
};

module.exports = {
  register,
  login,
  refreshAccessToken,
  logout,
  changePassword,
};
