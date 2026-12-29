# =============================================================================
# The Greggory Systems And Strategy Firm — container manifest
#
# Used by Render's "Web Service -> Dockerfile" flow (and any other Docker host).
# The project ALSO ships a render.yaml Blueprint (native Node runtime) — both
# deploy the exact same thing (Express API + built React dist/ on one origin).
# The container file simply gives the "Select manifest" / Docker path a
# manifest to find, and mirrors the blueprint's build & start commands.
#
# Build:   package.json at "$site/" → npm install (incl. dev) → vite build
# Runtime: prod deps only + dist/ + server code + schema/bootstrap scripts.
# =============================================================================
FROM node:22-bookworm-slim AS build

WORKDIR /app
ENV NODE_ENV=production

# App lives in this subdirectory of the repo (keep the source layout intact).
#
# NOTE: the folder name contains a SPACE, which requires the JSON array form.
# Two other forms were tried and both fail under BuildKit:
#   COPY "dir with space/x"  -> "unexpected end of statement while looking for
#                               matching double-quote" (a quoted source is read
#                               as the JSON exec form, so the space breaks it)
#   COPY dir\ with\ space/x  -> "not found: /dir-with-space" (COPY is not a
#                               shell, so the backslash is treated as a path
#                               separator rather than an escape character)
# The JSON array form passes each path as ONE string and is the documented way
# to handle spaces.
COPY ["The-Greggory-Systems-And-Strategy-firm website/package.json", "./package.json"]
COPY ["The-Greggory-Systems-And-Strategy-firm website/package-lock.json", "./package-lock.json"]
RUN npm install --no-audit --no-fund --include=dev

COPY ["The-Greggory-Systems-And-Strategy-firm website/", "./"]
RUN npm run build && rm -rf node_modules

# -----------------------------------------------------------------------------
FROM node:22-bookworm-slim AS runtime

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

COPY --from=build /app/package.json ./package.json
COPY --from=build /app/server.js ./server.js
COPY --from=build /app/server ./server
COPY --from=build /app/backend ./backend
# The SQL seed dump lives outside database/. Keep its folder in the image so
# local database setup tools can find it when explicitly run by an operator.
COPY --from=build /app/The-Greggory-Systems-And-Strategy-firm-db-main ./The-Greggory-Systems-And-Strategy-firm-db-main
COPY --from=build /app/database ./database
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/dist ./dist
COPY --from=build /app/public ./public
COPY --from=build /app/index.html ./index.html
COPY --from=build /app/seo.config.json ./seo.config.json

RUN npm install --no-audit --no-fund --omit=dev \
 && mkdir -p uploads public

EXPOSE 3000
# XAMPP is local to the developer's machine and is not reachable from this
# container. Start the API without running local database setup scripts.
CMD ["node", "server.js"]