import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "ankle",
		compatibilityDate: "2026-12-01",
		entrypoint: "worker/index.ts",
		observability: {
			enabled: true,
		},
		assets: {
			notFoundHandling: "single-page-application",
			runWorkerFirst: [
				"/api/*",
			],
		},
		env: {
			DB: bindings.d1({
				id: "af2d5074-e9fa-45a9-a9e3-4a07a3d44dcd",
				name: "ankle-db",
			}),
		},
	},
});
