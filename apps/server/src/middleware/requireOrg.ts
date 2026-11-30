import type { RequestHandler } from "express";
import type { OrgRole } from "@prisma/client";
import { prisma } from "../lib/prisma.ts";
import { HttpError } from "./errorHandler.ts";

export function requireOrg(requiredRole: OrgRole): RequestHandler {
  return async (req, res, next) => {
    const orgId = req.params.orgId;
    const userId = res.locals.user.id;

    if (typeof orgId !== "string" || !orgId) {
      throw new HttpError(400, "Organization ID required");
    }

    const membership = await prisma.orgMember.findUnique({
      where: {
        userId_orgId: { userId, orgId },
      },
      select: { role: true },
    });

    if (!membership) {
      throw new HttpError(403, "Organization membership required");
    }

    if (requiredRole === "ADMIN" && membership.role !== "ADMIN") {
      throw new HttpError(403, "Admin access required");
    }

    res.locals.orgId = orgId;
    next();
  };
}