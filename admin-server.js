require("./src/config/database");
const express = require("express");
const swaggerUi = require("swagger-ui-express");
const swaggerSpec = require("./src/docs/openapi/adminSwagger");
const authRoutes = require("./src/modules/admin/authRoutes");
const healthRoutes = require("./src/modules/health/healthRoutes");
const authMiddleware = require("./src/shared/http/authMiddleware");
const roleMiddleware = require("./src/shared/http/roleMiddleware");
const managementRoutes = require("./src/modules/admin/managementRoutes");

const app = express();
app.locals.portal = "admin";
app.locals.requiredRole = "ADMIN";
app.use(require('./src/shared/http/apiEnvelope'));
app.use(express.json());
require('./src/shared/http/rateLimit').install(app);
app.get('/uploads/:id',require('./src/modules/media/mediaService').serve);
app.use('/api',require('./src/modules/auth/identityRoutes'));
app.use('/api',require('./src/modules/media/mediaRoutes'));
app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);

// Tất cả API quản trị đều phải đi qua kiểm tra tài khoản và quyền hiện tại từ DB.
const adminRouter = express.Router();
adminRouter.use(authMiddleware, roleMiddleware("ADMIN"));
adminRouter.use(managementRoutes);
app.use("/api/admin", adminRouter);
// Web cùng origin; chỉ shell công khai, dữ liệu vẫn qua JWT + quyền ADMIN.
app.get(/^\/admin$/, (req, res) => res.redirect(308, '/admin/'));
app.use('/admin', require('./src/modules/admin/webRoutes'));

app.use("/api", (req, res) => res.status(404).json({ message: "API không tồn tại trên cổng admin" }));
app.use("/", swaggerUi.serveFiles(swaggerSpec), swaggerUi.setup(swaggerSpec));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.type === "entity.parse.failed") return res.status(400).json({ message: "Body JSON không hợp lệ" });
  if (error.type === "entity.too.large") return res.status(413).json({ message: "Body vượt giới hạn kích thước" });
  console.error(error);
  return res.status(500).json({ message: "Lỗi máy chủ" });
});

if (require.main === module) {
  const port = process.env.ADMIN_PORT || 3010;
  app.listen(port, process.env.BIND_HOST || "0.0.0.0", () => console.log(`Admin API và Swagger: http://localhost:${port}`));
}

module.exports = app;
