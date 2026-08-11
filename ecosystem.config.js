module.exports = {
  apps: [
    {
      name: "design-backend",
      cwd: "/Users/apple/design-assets-workbench/backend",
      script: ".venv/bin/python",
      args: "-m uvicorn app.main:app --host 0.0.0.0 --port 8800",
      interpreter: "none",
      env: {
        VISION_PROVIDER: "mock",
        DATABASE_URL: "sqlite:////Users/apple/design-assets-workbench/backend/design_assets.db",
        REQUIRE_EXISTING_DATABASE: "true",
        CORS_ORIGINS: "http://localhost:3300,http://127.0.0.1:3300,http://192.168.110.184:3300,http://192.168.9.23:3300"
      },
      max_restarts: 10,
      restart_delay: 3000
    },
    {
      name: "design-frontend",
      cwd: "/Users/apple/design-assets-workbench/frontend",
      script: "node",
      args: ".next/standalone/server.js",
      env: {
        BACKEND_URL: "http://127.0.0.1:8800",
        PORT: "3300",
        HOSTNAME: "0.0.0.0"
      },
      max_restarts: 10,
      restart_delay: 3000
    }
  ]
};
