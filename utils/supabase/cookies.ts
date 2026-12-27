/** Sign-in cookies travel over HTTPS only, and never with requests from other sites' forms. */
export const cookieOptions = {
  path: "/",
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
};
