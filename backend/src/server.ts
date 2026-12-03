import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { createMemoryStore } from "./lib/store.js";
import { startCartReminderScheduler } from "./lib/analytics-jobs.js";

const store = createMemoryStore();
const app = createApp(store);
startCartReminderScheduler(store);

app.listen(env.port, () => {
  console.log(`ShopNest API listening on http://localhost:${env.port}`);
});
