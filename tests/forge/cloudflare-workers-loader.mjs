export async function resolve(specifier, context, nextResolve) {
  if (specifier === "cloudflare:workers") {
    return {
      url: "data:text/javascript,export%20class%20DurableObject%20%7B%20constructor(ctx%2C%20env)%20%7B%20this.ctx%20%3D%20ctx%3B%20this.env%20%3D%20env%3B%20%7D%20%7D",
      shortCircuit: true
    };
  }
  return nextResolve(specifier, context);
}
