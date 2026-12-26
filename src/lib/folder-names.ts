// The database enforces this too (see supabase/migrations/20261226004500_saved_questions.sql).
export const FOLDER_NAME_LIMIT = 40;

/** What practice calls saved questions that aren't in any folder. The database knows this word. */
export const NO_FOLDER = "none";
