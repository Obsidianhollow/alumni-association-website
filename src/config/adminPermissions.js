
export const ADMIN_PERMISSIONS = Object.freeze({
  dashboard: Object.freeze([
    "view",
  ]),

  members: Object.freeze([
    "view",
    "edit",
    "approve",
    "reject",
  ]),

  membership: Object.freeze([
    "view",
    "approve",
    "reject",
    "verify_payment",
  ]),

  donations: Object.freeze([
    "view",
    "edit",
    "verify_payment",
  ]),

  events: Object.freeze([
    "view",
    "create",
    "edit",
    "delete",
    "manage_registrations",
    "verify_payment",
  ]),

  notices: Object.freeze([
    "view",
    "create",
    "edit",
    "delete",
  ]),

  admins: Object.freeze([
    "view",
    "invite",
    "approve",
    "suspend",
    "manage_permissions",
  ]),

  reports: Object.freeze([
    "view",
    "export",
  ]),

  settings: Object.freeze([
    "view",
    "edit",
  ]),
});


// ==========================================
// VALIDATE A SINGLE PERMISSION
// ==========================================

export const isValidPermission = (permission) => {
  if (typeof permission !== "string") {
    return false;
  }

  const parts = permission.split(".");

  if (parts.length !== 2) {
    return false;
  }

  const [module, action] = parts;

  if (!module || !action) {
    return false;
  }

  // Ensure module is explicitly defined
  if (!Object.hasOwn(ADMIN_PERMISSIONS, module)) {
    return false;
  }

  return ADMIN_PERMISSIONS[module].includes(action);
};


// ==========================================
// VALIDATE COMPLETE PERMISSIONS OBJECT
// ==========================================

export const validatePermissions = (permissions) => {
  if (
    !permissions ||
    typeof permissions !== "object" ||
    Array.isArray(permissions)
  ) {
    return false;
  }

  // Only accept ordinary objects or null-prototype objects
  const prototype = Object.getPrototypeOf(permissions);

  if (
    prototype !== Object.prototype &&
    prototype !== null
  ) {
    return false;
  }

  for (const [module, actions] of Object.entries(permissions)) {

    // Validate module
    if (!Object.hasOwn(ADMIN_PERMISSIONS, module)) {
      return false;
    }

    // Validate actions object
    if (
      !actions ||
      typeof actions !== "object" ||
      Array.isArray(actions)
    ) {
      return false;
    }

    const actionPrototype = Object.getPrototypeOf(actions);

    if (
      actionPrototype !== Object.prototype &&
      actionPrototype !== null
    ) {
      return false;
    }

    for (const [action, allowed] of Object.entries(actions)) {

      // Validate action name
      if (!ADMIN_PERMISSIONS[module].includes(action)) {
        return false;
      }

      // Permission must be explicitly true or false
      if (typeof allowed !== "boolean") {
        return false;
      }
    }
  }

  return true;
};
