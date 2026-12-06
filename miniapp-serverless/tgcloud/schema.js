import { table, text, integer, index } from 'sdk/db';
export const arcade_players=table('arcade_players',{
 id:text('id').primaryKey(),username:text('username'),state:text('state').notNull(),revision:integer('revision').notNull().default(0)
},t=>({byUsername:index('arcade_players_username').on(t.username)}));
export const arcade_owner=table('arcade_owner',{key:text('key').primaryKey(),user_id:text('user_id').notNull()});
