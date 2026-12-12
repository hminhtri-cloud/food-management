const createSwaggerSpec = require("./createSwaggerSpec");
const addWorkflowSpec = require("./workflowSpec");

module.exports = require('./completionSpec')(addWorkflowSpec(createSwaggerSpec("Food Management - User API", ["auth/*Routes.js", "account/*Routes.js", "catalog/*Routes.js", "fridge/*Routes.js", "recipes/*Routes.js", "health/*Routes.js"])));
