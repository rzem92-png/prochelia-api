import worker from "./index.js";

// Preview-only entrypoint: Production continues to use src/index.js directly.
export { ForgeRuntime } from "./forge/runtime.js";
export default worker;
