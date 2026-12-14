import { createRoyaltyApiMiddleware } from "../server/royaltyApp.js";

const apiHandler = createRoyaltyApiMiddleware();

export default async function handler(req, res) {
  return apiHandler(req, res);
}
