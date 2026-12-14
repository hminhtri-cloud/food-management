const express = require("express");
const pool = require("../../config/database");
const router = express.Router();

/**
 * @swagger
 * /api/health:
 *   get:
 *     summary: Kiểm tra backend và kết nối database
 *     tags: [System]
 *     responses:
 *       200:
 *         description: Hệ thống sẵn sàng, trả tên cổng user hoặc admin
 *       500:
 *         description: Không kết nối được database
 */
router.get("/", async (req, res) => {
  try {
    await pool.query("SELECT NOW()");
    return res.json({
      message: "Backend and database are running", portal: req.app.locals.portal,
      release: process.env.APP_RELEASE || "completion-20261211",
      capabilities: req.app.locals.portal === "user"
        ? ["day-plans-v1", "households-v1", "ai-images-v1", "ai-receipts-v1", "ai-chat-v1", "ai-import-v1", "random-plans-v1", "ingredient-defaults-v1", "partial-cooking-v1", "user-web-v1"]
        : ["admin-catalog-v1", "admin-reviews-v1", "admin-web-v1", "admin-user-roles-v1"],
      aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  } catch (error) {
    console.error(error.message);
    return res.status(500).json({ message: "Database connection failed" });
  }
});

module.exports = router;
