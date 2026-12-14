const express = require("express");
require("./src/config/database");
const userRoutes = require('./src/app/userRoutes');
const media=require('./src/modules/media/mediaService');

//swagger
const swaggerUi = require("swagger-ui-express");
const swaggerSpec = require("./src/docs/openapi/swagger");

const app = express();
const PORT = process.env.USER_PORT || process.env.PORT || 3000;
app.locals.portal = "user";
app.locals.requiredRole = "USER";

app.use(require('./src/shared/http/apiEnvelope'));
app.use(express.json());
require('./src/shared/http/rateLimit').install(app);
app.get('/uploads/:id',media.serve);

app.use((req, res, next) => {
  const startedAt = Date.now();

  res.on("finish", () => {
    console.log(
      `${new Date().toISOString()} ${req.method} ${req.path} ` +
        `${res.statusCode} ${Date.now() - startedAt}ms`,
    );
  });

  next();
});
app.use('/api', userRoutes);
app.get(/^\/app$/, (req, res) => res.redirect(308, '/app/'));
app.use('/app', require('./src/modules/account/userWebRoutes'));
app.use("/api", (req, res) =>
  res.status(404).json({ message: "API không tồn tại trên cổng user" }),
);
app.use("/", swaggerUi.serveFiles(swaggerSpec), swaggerUi.setup(swaggerSpec));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.type === "entity.parse.failed") return res.status(400).json({ message: "Body JSON không hợp lệ" });
  if (error.type === "entity.too.large") return res.status(413).json({ message: "Body vượt giới hạn kích thước" });
  console.error(error);
  return res.status(500).json({ message: "Lỗi máy chủ" });
});

if (require.main === module) {
  app.listen(PORT, process.env.BIND_HOST || "0.0.0.0", () => {
    console.log(`User API và Swagger: http://localhost:${PORT}`);
  });
}

module.exports = app;
