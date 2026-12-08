import { Router } from "express";
import supabase from "../config/supabase.js";
import authMiddleware from "../middleware/authMiddleware.js";
import permissionMiddleware from "../middleware/permissionMiddleware.js";
import { listVisaFeeImports } from "../modules/visaFees/visaFees.repository.js";
import { getTenantOrganizationScope } from "../utils/tenantSecurity.js";

const router = Router();

router.get("/", authMiddleware, permissionMiddleware("invoicing", "view"), async (req, res) => {
  let databaseIdentity = null;

  try {
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc("debug_database_identity");

      if (rpcError) {
        console.warn("Database identity RPC unavailable:", rpcError.message);
      } else {
        databaseIdentity = rpcData;
      }
    } catch (rpcError) {
      console.warn("Database identity RPC skipped:", rpcError.message);
    }

    const data = await listVisaFeeImports(getTenantOrganizationScope(req.auth), { limit: 1 });

    return res.json({
      success: true,
      data,
      databaseIdentity,
    });
  } catch (error) {
    console.error("Debug DB route error:", error);
    return res.status(500).json({
      success: false,
      error: error.message,
      databaseIdentity,
    });
  }
});

export default router;
