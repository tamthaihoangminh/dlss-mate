import { describe, expect, it } from "vitest";
import { cardDevicesFrom, classifyCard, pickGraphicsCards } from "../src/main/core/graphicsCard";

const NVIDIA = 0x10de;
const INTEL = 0x8086;

describe("what Electron reports about the cards", () => {
  it("keeps the maker's number and the name of every card", () => {
    expect(cardDevicesFrom({ gpuDevice: [{ vendorId: NVIDIA, deviceString: "NVIDIA GeForce RTX 5090", deviceId: 1, active: false }], auxAttributes: {} })).toEqual([
      { vendorId: NVIDIA, deviceString: "NVIDIA GeForce RTX 5090" },
    ]);
  });

  it("reads anything else as no cards", () => {
    expect(cardDevicesFrom(undefined)).toEqual([]);
    expect(cardDevicesFrom({ gpuDevice: "none" })).toEqual([]);
    expect(cardDevicesFrom({ gpuDevice: [{ vendorId: "0x10de", deviceString: 5 }] })).toEqual([]);
  });
});

describe("the graphics card and DLSS 5", () => {
  it("knows the cards NVIDIA makes DLSS 5 for", () => {
    expect(classifyCard("NVIDIA GeForce RTX 5090")).toBe("ready");
    expect(classifyCard("NVIDIA GeForce RTX 5070 Ti Laptop GPU")).toBe("ready");
    expect(classifyCard("NVIDIA RTX PRO 3000 Blackwell Generation Laptop GPU")).toBe("ready");
    expect(classifyCard("NVIDIA RTX PRO 6000 Blackwell Max-Q Workstation Edition")).toBe("ready");
  });

  it("calls cards of earlier generations older", () => {
    expect(classifyCard("NVIDIA GeForce RTX 4090")).toBe("older");
    expect(classifyCard("NVIDIA GeForce RTX 3060 Laptop GPU")).toBe("older");
    expect(classifyCard("NVIDIA GeForce RTX 2080 SUPER")).toBe("older");
    expect(classifyCard("NVIDIA RTX PRO 4000 Ada Generation")).toBe("older");
    expect(classifyCard("NVIDIA RTX A2000")).toBe("older");
  });

  it("does not mistake a number in a name for the series", () => {
    expect(classifyCard("NVIDIA GeForce RTX 4050")).toBe("older");
    expect(classifyCard("NVIDIA RTX PRO 5000 Ada Generation")).toBe("older");
  });

  it("says a card without RTX cannot run it, and owns up to a name it does not know", () => {
    expect(classifyCard("NVIDIA GeForce GTX 1660 Ti")).toBe("unsuitable");
    expect(classifyCard("Intel(R) Iris(R) Xe Graphics")).toBe("unsuitable");
    expect(classifyCard("NVIDIA RTX PRO 6000 Rubin Generation")).toBe("unknown");
  });

  it("finds the NVIDIA card among others, and names the rest", () => {
    expect(
      pickGraphicsCards([
        { vendorId: INTEL, deviceString: "Intel(R) Graphics" },
        { vendorId: NVIDIA, deviceString: "NVIDIA GeForce RTX 5080" },
        { vendorId: 0x1414, deviceString: "Microsoft Basic Render Driver" },
        { vendorId: INTEL, deviceString: "" },
      ]),
    ).toEqual({ name: "NVIDIA GeForce RTX 5080", verdict: "ready", others: ["Intel(R) Graphics"] });
  });

  it("reads the maker from the name when the number is missing", () => {
    expect(pickGraphicsCards([{ deviceString: "NVIDIA GeForce RTX 4070" }])).toMatchObject({ name: "NVIDIA GeForce RTX 4070", verdict: "older" });
  });

  it("lets the card that can run DLSS 5 speak for a computer with two NVIDIA cards", () => {
    expect(
      pickGraphicsCards([
        { vendorId: NVIDIA, deviceString: "NVIDIA GeForce RTX 3050" },
        { vendorId: NVIDIA, deviceString: "NVIDIA RTX PRO 3000 Blackwell Generation Laptop GPU" },
      ]),
    ).toMatchObject({ name: "NVIDIA RTX PRO 3000 Blackwell Generation Laptop GPU", verdict: "ready" });
  });

  it("says so when there is no NVIDIA card", () => {
    expect(pickGraphicsCards([{ vendorId: INTEL, deviceString: "Intel(R) Graphics" }, { vendorId: 0x1002, deviceString: "AMD Radeon RX 7800M XT" }])).toEqual({
      name: null,
      verdict: "unsuitable",
      others: ["Intel(R) Graphics", "AMD Radeon RX 7800M XT"],
    });
    expect(pickGraphicsCards([])).toEqual({ name: null, verdict: "unsuitable", others: [] });
  });

  it("owns up to an NVIDIA card whose name it could not read", () => {
    expect(pickGraphicsCards([{ vendorId: NVIDIA }, { vendorId: 0x1414, deviceString: "Microsoft Basic Render Driver" }])).toEqual({ name: null, verdict: "unknown", others: [] });
  });
});
