import type { APIRoute } from "astro";
import { isOdooConfigured, fieldsGet, createRecord, readRecord, searchRead } from "../../../lib/odoo-client";

export const prerender = false;

export const GET: APIRoute = async () => {
  if (!isOdooConfigured()) {
    return new Response(JSON.stringify({ configured: false, message: "Odoo non configuré" }), { status: 503 });
  }
  try {
    const taskFields = await fieldsGet("project.task");
    const eventFields = await fieldsGet("event.event");

    const taskId = await createRecord("project.task", {
      name: "[Astro] Tâche test via /api/odoo/test",
      description: "Créée depuis l'Admin Astro pour valider le bridge Odoo.",
      priority: "1",
    });
    const task = await readRecord("project.task", taskId, ["name", "description", "priority", "stage_id"]);

    const tasks = await searchRead("project.task", [], ["name", "priority"], { limit: 5 });

    return new Response(JSON.stringify({
      configured: true,
      taskFieldsCount: Object.keys(taskFields as Record<string, unknown>).length,
      eventFieldsCount: Object.keys(eventFields as Record<string, unknown>).length,
      createdTaskId: taskId,
      createdTask: task,
      recentTasks: tasks,
    }, null, 2), { status: 200, headers: { "Content-Type": "application/json" } });
  } catch (error) {
    return new Response(JSON.stringify({
      configured: true,
      error: error instanceof Error ? error.message : "Erreur inconnue",
    }), { status: 502, headers: { "Content-Type": "application/json" } });
  }
};
