// The dashboard becomes a page (module) that is granted per user, like the others.
// Existing users keep it so nobody loses access; new users get it only when selected.

const MODULE = { code: 'dashboard', name: 'Dashboard', sort_order: 1 };
const PERMISSION = { code: 'dashboard.read', description: 'View the dashboard', module_code: MODULE.code };
const ROLES = ['superadmin', 'admin', 'staff'];

export async function up(knex) {
  await knex('modules').insert(MODULE);
  await knex('permissions').insert(PERMISSION);
  const permissionId = await knex('permissions').where({ code: PERMISSION.code }).first('id').then((r) => r.id);
  const roleIds = await knex('roles').whereIn('code', ROLES).pluck('id');
  await knex('role_permissions').insert(roleIds.map((roleId) => ({ role_id: roleId, permission_id: permissionId })));
  await knex.raw(`
    INSERT IGNORE INTO user_modules (user_id, module_code)
    SELECT id, ? FROM users
  `, [MODULE.code]);
}

export async function down(knex) {
  const permissionId = await knex('permissions').where({ code: PERMISSION.code }).first('id').then((r) => r?.id);
  if (permissionId) {
    await knex('role_permissions').where({ permission_id: permissionId }).delete();
    await knex('permissions').where({ id: permissionId }).delete();
  }
  await knex('user_modules').where({ module_code: MODULE.code }).delete();
  await knex('modules').where({ code: MODULE.code }).delete();
}
