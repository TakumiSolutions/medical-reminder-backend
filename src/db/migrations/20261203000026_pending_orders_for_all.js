// The pending medicine order page is open to every user: its permission belongs to no page
// (module), so every role has it without it being granted per user.

const PERMISSION = { code: 'pending_orders.create', description: 'Record a pending medicine order', module_code: null };
const ROLES = ['superadmin', 'admin', 'staff'];

export async function up(knex) {
  await knex('permissions').insert(PERMISSION);
  const permissionId = await knex('permissions').where({ code: PERMISSION.code }).first('id').then((r) => r.id);
  const roleIds = await knex('roles').whereIn('code', ROLES).pluck('id');
  await knex('role_permissions').insert(roleIds.map((roleId) => ({ role_id: roleId, permission_id: permissionId })));
}

export async function down(knex) {
  const permissionId = await knex('permissions').where({ code: PERMISSION.code }).first('id').then((r) => r?.id);
  if (permissionId) {
    await knex('role_permissions').where({ permission_id: permissionId }).delete();
    await knex('permissions').where({ id: permissionId }).delete();
  }
}
