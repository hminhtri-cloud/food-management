const createSwaggerSpec = require("./createSwaggerSpec");
const addManagementSpec = require("./adminManagementSpec");

module.exports = require('./completionSpec')(addManagementSpec(createSwaggerSpec("Food Management - Admin API", ["admin/*Routes.js", "health/healthRoutes.js"])),true);
