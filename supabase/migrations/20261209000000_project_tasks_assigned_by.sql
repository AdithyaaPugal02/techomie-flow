-- The projects API records who assigned each project task (project_tasks.assigned_by)
-- and reads it back on every project view, but the column was never added to the
-- schema. Without it, "Convert to project" stops part-way (the project is created
-- but its checklist tasks are not), "Add task" fails, and opening a project fails.
ALTER TABLE public.project_tasks ADD COLUMN IF NOT EXISTS assigned_by text;
