import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  return knex.schema.createTable('pairings', (table) => {
    table.increments('id').primary();
    table.uuid('pairing_id').notNullable().unique().defaultTo(knex.raw('gen_random_uuid()'));
    table.text('user1_id').notNullable();
    table.text('user2_id').notNullable();
    table.integer('user1_signup_id').references('id').inTable('signups');
    table.integer('user2_signup_id').references('id').inTable('signups');
    table.text('interview_type').notNullable();
    table.text('conversation_id').nullable();
    table.text('match_type').notNullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.raw('NOW()'));

    table.index('created_at', 'idx_recent_pairings');
  });
}

export async function down(knex: Knex): Promise<void> {
  return knex.schema.dropTable('pairings');
}
