const router = require("express").Router();
const catalogController = require("./catalogController");
const users = require("./userController");
const statistics = require("./statisticsController");

// Auth và role ADMIN được áp dụng một lần tại admin-server.js trước khi mount.
for (const resource of ["recipes", "ingredients", "regions",'ingredient-categories']) {
  const controller = catalogController(resource);
  router.get(`/${resource}`, controller.list);
  router.get(`/${resource}/:id`, controller.get);
  router.post(`/${resource}`, controller.create);
  router.put(`/${resource}/:id`, controller.update);
  router.delete(`/${resource}/:id`, controller.delete);
}
router.get("/users", users.list);
router.get("/users/:id", users.get);
router.patch("/users/:id/status", users.updateStatus);
router.patch("/users/:id/role", users.updateRole);
router.get("/statistics/overview", statistics.overview);
router.get("/statistics/recipes", statistics.recipes);
router.get("/statistics/ai", statistics.ai);
const reviews=require('../recipes/reviewController');
router.get('/reviews',reviews.adminList);
router.patch('/reviews/:id/visibility',reviews.moderate);

module.exports = router;
