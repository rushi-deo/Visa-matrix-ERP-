import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const readSource = (relativePath) =>
  readFile(new URL(relativePath, import.meta.url), "utf8");

test("older CRM reads only through fetchLeads and preserves visible API errors", async () => {
  const [crm, adapter] = await Promise.all([
    readSource("../Pages/CRM.jsx"),
    readSource("./leadsApi.js"),
  ]);

  assert.match(crm, /fetchLeads/);
  assert.match(crm, /setLeadError\(error instanceof Error \? error\.message/);
  assert.match(crm, /!loading && leadError/);
  assert.match(adapter, /client\.get\("\/leads"/);
  assert.doesNotMatch(crm, /mockApi|mock-data|createLead|updateLead|deleteLead/);
});

test("unavailable CRM actions are disabled and cannot submit Leads requests", async () => {
  const [crm, leadList, modulePage, profileService, profileDetailPage] = await Promise.all([
    readSource("../Pages/CRM.jsx"),
    readSource("../loveable/routes/_app.crm.leads.tsx"),
    readSource("../loveable/components/common/ModulePage.tsx"),
    readSource("../loveable/services/profile-detail.service.ts"),
    readSource("../loveable/components/profiles/ProfileDetailPage.tsx"),
  ]);

  assert.match(crm, /disabled[\s\S]*Lead creation unavailable/);
  assert.match(crm, /disabled[\s\S]*Scheduling unavailable/);
  assert.match(crm, /disabled[\s\S]*Conversion unavailable/);
  assert.doesNotMatch(crm, /onSubmit|createLead|updateLead/);
  assert.match(leadList, /primaryActionDisabled/);
  assert.match(modulePage, /disabled=\{primaryActionDisabled\}/);
  assert.match(profileService, /actions: \[\]/);
  assert.match(profileDetailPage, /entity === "lead"\s*\?\s*\[\]/);
});

test("new Leads list and detail routes have no mock-data fallback", async () => {
  const [leadList, profileService] = await Promise.all([
    readSource("../loveable/routes/_app.crm.leads.tsx"),
    readSource("../loveable/services/profile-detail.service.ts"),
  ]);
  const leadDetailBranch = profileService.match(
    /if \(entity === "lead"\) \{([\s\S]*?)\n\s*\}/,
  )?.[1];

  assert.match(leadList, /fetchLeads\(\)/);
  assert.match(leadList, /setLoadError\(error instanceof Error/);
  assert.match(profileService, /return leadProfile\(await getLead\(id\)\)/);
  assert.ok(leadDetailBranch);
  assert.doesNotMatch(leadDetailBranch, /leads\.find|mock/);
});
