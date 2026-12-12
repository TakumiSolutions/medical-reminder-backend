// Staff only see deliveries assigned to them, and orders they completed used to be created
// unassigned. Give those existing open deliveries to the staff member who created them.
export async function up(knex) {
  await knex.raw(`
    UPDATE deliveries d
    JOIN user_roles ur ON ur.user_id = d.created_by
    JOIN roles r ON r.id = ur.role_id AND r.code = 'staff'
    SET d.assigned_to = d.created_by
    WHERE d.assigned_to IS NULL AND d.status NOT IN ('delivered', 'cancelled')
  `);
}

// Not reversible: the previous (unassigned) state is not recorded.
export async function down() {}
