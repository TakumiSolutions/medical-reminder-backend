/** Audit log access is reserved for superadmins. */
export async function up(knex) {
  const admin = await knex('roles').where({ code: 'admin' }).first('id');
  const permission = await knex('permissions').where({ code: 'audit_logs.read' }).first('id');
  if (!admin || !permission) return;

  await knex('role_permissions').where({ role_id: admin.id, permission_id: permission.id }).delete();
}

/** Restore the previous admin grant if this migration is rolled back. */
export async function down(knex) {
  const admin = await knex('roles').where({ code: 'admin' }).first('id');
  const permission = await knex('permissions').where({ code: 'audit_logs.read' }).first('id');
  if (!admin || !permission) return;

  const existing = await knex('role_permissions').where({ role_id: admin.id, permission_id: permission.id }).first('role_id');
  if (!existing) await knex('role_permissions').insert({ role_id: admin.id, permission_id: permission.id });
}
