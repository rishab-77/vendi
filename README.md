# Vendi (monorepo) — Phase 1 core

Built so far (tested, 16 unit tests): shared types + WS contract, Prisma schema, Agent SDK runner (runs inside the sandbox),
system-prompt builder, output filter (hides tool calls/diffs/paths), layered verifier, shared publish policy (`canShip`).

    npm i --ignore-scripts && npm test && npm run typecheck     # bun install also works
    cd apps/server && npx prisma validate && npx prisma generate  # needs network; NOT yet validated

Not built yet: auth, org/project CRUD, e2b template + sandbox services, WebSocket server, web app (phases 1-2 and 3-8 of the plan).
