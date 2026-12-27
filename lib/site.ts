/** The public address; APP_URL is only known at runtime, so pages using it must be dynamic. */
export const siteUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
