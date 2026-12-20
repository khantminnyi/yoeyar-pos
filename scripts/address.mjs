// the address the tablets open. vpns and virtual machines bring network cards of their own, skip those
import os from "node:os";

export function address() {
  const found = Object.entries(os.networkInterfaces())
    .filter(([name]) => !/vethernet|wsl|virtual|vmware|vpn|proton|tailscale|bluetooth/i.test(name))
    .flatMap(([, list]) => list)
    .filter((a) => a.family === "IPv4" && !a.internal && a.netmask !== "255.255.255.255" && !a.address.startsWith("169.254."))
    .map((a) => a.address);
  return found.find((a) => a.startsWith("192.168.")) ?? found[0] ?? null;
}

if (import.meta.main) {
  const a = address();
  console.log(a ? `tablets open  http://${a}:${process.env.PORT || 3000}` : "not on any wifi yet, so tablets can't reach this laptop");
}
