const jwt = require("jsonwebtoken");
const pool = require("../../config/database");

const authMiddleware = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      message: "Chưa đăng nhập",
    });
  }

  const token = authHeader.split(" ")[1];

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
    if(!Number.isInteger(decoded.userId)||decoded.userId<=0||(decoded.sid!==undefined&&(!Number.isInteger(decoded.sid)||decoded.sid<=0)))throw new Error('Invalid claims');
  } catch (error) {
    return res.status(401).json({
      message: "Token không hợp lệ hoặc đã hết hạn",
    });
  }

  try {
    const result = await pool.query(
      `SELECT id, role, token_version
       FROM users
       WHERE id = $1 AND status = 'ACTIVE'`,
      [decoded.userId],
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        message: "Tài khoản không còn hoạt động",
      });
    }

    const user = result.rows[0];
    if ((decoded.ver || 0) !== user.token_version) return res.status(401).json({message:"Phiên đã bị thu hồi"});
    if (decoded.sid) {
      const session=await pool.query('SELECT id FROM refresh_tokens WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL AND expires_at>NOW()',[decoded.sid,user.id]);
      if(!session.rows.length)return res.status(401).json({message:"Phiên đã bị thu hồi"});
    }
    if (req.app.locals.requiredRole && user.role !== req.app.locals.requiredRole) {
      return res.status(403).json({
        message: "Tài khoản không có quyền truy cập cổng này",
      });
    }

    // Lấy role hiện tại từ DB, không tin role cũ còn trong JWT.
    req.user = { ...decoded, userId: user.id, role: user.role };
    next();
  } catch (error) {
    console.error(error.message);
    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

module.exports = authMiddleware;
