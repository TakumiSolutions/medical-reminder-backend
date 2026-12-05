// Photos, videos, audio and documents in the WhatsApp inbox, kept in the database. A file is
// stored in 1 MB chunks so no single row is large (TiDB limits one row to 6 MB). Files a
// customer sends are fetched from Meta after the webhook (state "pending" until then).

export async function up(knex) {
  await knex.schema.createTable('whatsapp_media', (t) => {
    t.bigIncrements('id').primary();
    // The branch whose WhatsApp number sent or received it (whose token can fetch it from Meta).
    t.integer('branch_id').unsigned().notNullable().references('branches.id').onDelete('RESTRICT');
    // Meta's media id, to fetch a customer's file.
    t.string('wa_media_id', 64).nullable();
    t.string('mime_type', 100).notNullable();
    t.string('filename', 255).nullable();
    t.integer('size_bytes').unsigned().nullable();
    t.enum('state', ['pending', 'downloading', 'ready', 'too_large', 'failed']).notNullable();
    t.string('error', 255).nullable();
    t.dateTime('created_at').notNullable().defaultTo(knex.fn.now());
    t.dateTime('updated_at').notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('whatsapp_media_chunks', (t) => {
    t.bigInteger('media_id').unsigned().notNullable().references('whatsapp_media.id').onDelete('CASCADE');
    t.integer('seq').unsigned().notNullable();
    t.specificType('data', 'MEDIUMBLOB').notNullable();
    t.primary(['media_id', 'seq']);
  });

  await knex.schema.alterTable('whatsapp_messages', (t) => {
    t.bigInteger('media_id').unsigned().nullable().references('whatsapp_media.id').onDelete('SET NULL');
  });
}

export async function down(knex) {
  await knex.schema.alterTable('whatsapp_messages', (t) => {
    t.dropForeign(['media_id']);
    t.dropColumn('media_id');
  });
  await knex.schema.dropTable('whatsapp_media_chunks');
  await knex.schema.dropTable('whatsapp_media');
}
