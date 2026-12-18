import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.daily("sweep races nobody called", { hourUTC: 20, minuteUTC: 30 }, internal.rooms.sweep, {});
export default crons;
