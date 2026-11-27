// types.ts
var CharacterClass = {
  SENTINEL: "\u54E8\u5175",
  GUIDE: "\u5411\u5BFC",
  UNKNOWN: "\u672A\u77E5"
};
var Affiliation = {
  TOWER: "\u767D\u5854",
  REBELS: "\u53CD\u53DB\u519B",
  NEUTRAL: "\u4E2D\u7ACB",
  UNKNOWN: "\u4E0D\u660E"
};
var BindingStatus = {
  UNBOUND: "\u672A\u7ED3\u5408",
  TEMPORARY_MARK: "\u4E34\u65F6\u6807\u8BB0",
  DEEP_LINK: "\u6DF1\u5EA6\u7ED3\u5408"
};
var ACTION_SPECIALS = [
  "DEEP_SLEEP",
  "RESTORE_CLEANLINESS",
  "CLEAR_UNREAD_MAIL",
  "CYCLE_SCENT",
  "VIEW_COLLECTION",
  "INVITE_NPC_TO_DORM",
  "GRANT_ITEM"
];

// content/validateContent.ts
var isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var isStr = (v) => typeof v === "string";
var isNum = (v) => typeof v === "number" && Number.isFinite(v);
var isBool = (v) => typeof v === "boolean";
var isActionSpecial = (v) => isStr(v) && ACTION_SPECIALS.includes(v);
var TRIGGER_TYPES = /* @__PURE__ */ new Set(["ACTION", "THRESHOLD", "ENTER", "NONE"]);
var COMPARISONS = /* @__PURE__ */ new Set(["gte", "lte", "gt", "lt", "eq"]);
var STAGES = /* @__PURE__ */ new Set(["\u521D\u8BC6", "\u8BD5\u63A2", "\u7F81\u7ECA", "\u4EB2\u5BC6", "\u8A93\u7EA6"]);
var readCombatId = (holder) => {
  const raw = holder.startCombatId;
  return isStr(raw) && raw.trim() !== "" ? raw : null;
};
var validateCombatLink = (holder, at, encounterIds, issues) => {
  if (holder.startCombatId === void 0) return;
  const cid = readCombatId(holder);
  if (cid === null) {
    issues.push({
      level: "error",
      at,
      text: `startCombatId\u300C${JSON.stringify(holder.startCombatId)}\u300D\u4E0D\u662F\u975E\u7A7A\u5B57\u7B26\u4E32\u2014\u2014\u8BE5\u5B57\u6BB5\u88AB\u5254\u9664\uFF08\u5220\u6389\u5B83\u5373\u8868\u793A\u8FD9\u6761\u8F7D\u4F53\u4E0D\u6302\u6218\u6597\uFF09`
    });
    return;
  }
  if (encounterIds === null) return;
  if (!encounterIds.has(cid)) {
    issues.push({
      level: "error",
      at,
      text: `startCombatId\u300C${cid}\u300D\u5728 combats.json \u91CC\u67E5\u4E0D\u5230\u2014\u2014\u906D\u9047\u88AB\u5220/\u6539\u540D\u540E\u8FD9\u91CC\u5C31\u6210\u4E86\u6B7B\u94FE\uFF0C\u73A9\u5BB6\u70B9\u4E86\u4F1A\u76F4\u63A5\u88AB\u5F39\u56DE\uFF0C\u5FC5\u987B\u5148\u4FEE\u597D\u518D\u4FDD\u5B58`
    });
  }
};
function validateEvents(raw, refs) {
  if (!Array.isArray(raw)) return [{ level: "error", at: "events", text: "\u6574\u4F53\u4E0D\u662F\u6570\u7EC4" }];
  const encounterIds = refSet(refs?.encounterIds);
  const issues = [];
  raw.forEach((e, i) => {
    const at = `events[${i}]${isObj(e) && isStr(e.id) ? " " + e.id : ""}`;
    const err = (text) => issues.push({ level: "error", at, text });
    const warn = (text) => issues.push({ level: "warn", at, text });
    if (!isObj(e)) {
      err("\u6761\u76EE\u4E0D\u662F\u5BF9\u8C61");
      return;
    }
    if (!isStr(e.id) || !e.id.trim()) err("\u7F3A\u5C11 id\uFF08\u5FC5\u586B\uFF0C\u5267\u60C5\u5F15\u7528\u5168\u9760\u5B83\uFF09");
    if (!isStr(e.title) || !e.title.trim()) warn("\u7F3A\u5C11 title");
    if (!isStr(e.narrative)) warn("narrative \u4E0D\u662F\u5B57\u7B26\u4E32");
    if (e.characterId !== void 0 && !isStr(e.characterId)) err("characterId \u4E0D\u662F\u5B57\u7B26\u4E32");
    if (!isObj(e.trigger) || !isStr(e.trigger.type) || !TRIGGER_TYPES.has(e.trigger.type)) {
      err("trigger.type \u7F3A\u5931\u6216\u4E0D\u662F ACTION/THRESHOLD/ENTER/NONE");
    } else {
      if (e.trigger.type === "ACTION" && !isStr(e.trigger.actionId)) err("ACTION \u89E6\u53D1\u5668\u7F3A\u5C11 actionId");
      if (e.trigger.type === "ENTER" && !isStr(e.trigger.locationId)) err("ENTER \u89E6\u53D1\u5668\u7F3A\u5C11 locationId");
    }
    if (!Array.isArray(e.choices) || e.choices.length === 0) {
      err("choices \u4E3A\u7A7A\u6216\u4E0D\u662F\u6570\u7EC4\uFF08\u73A9\u5BB6\u4F1A\u5361\u5728\u5F39\u7A97\u91CC\uFF09");
    } else {
      e.choices.forEach((c, j) => {
        const cat = `${at} \u9009\u9879${j + 1}`;
        if (!isObj(c)) {
          issues.push({ level: "error", at: cat, text: "\u9009\u9879\u4E0D\u662F\u5BF9\u8C61" });
          return;
        }
        if (!isStr(c.text) || !c.text.trim()) issues.push({ level: "warn", at: cat, text: "\u9009\u9879\u6587\u672C\u4E3A\u7A7A" });
        validateCombatLink(c, cat, encounterIds, issues);
        if (c.nextEventId !== void 0 && !isStr(c.nextEventId)) issues.push({ level: "error", at: cat, text: "nextEventId \u4E0D\u662F\u5B57\u7B26\u4E32" });
        if (c.effects !== void 0 && !Array.isArray(c.effects)) issues.push({ level: "error", at: cat, text: "effects \u4E0D\u662F\u6570\u7EC4" });
        if (Array.isArray(c.effects)) {
          c.effects.forEach((ef, k) => {
            if (!isObj(ef) || !isStr(ef.target) || !isStr(ef.stat) || !isNum(ef.value)) {
              issues.push({ level: "error", at: `${cat} \u6548\u679C${k + 1}`, text: "effect \u9700\u8981 {target, stat, value:number}" });
            }
          });
        }
      });
    }
    if (e.once !== void 0 && !isBool(e.once)) warn("once \u5E94\u4E3A true/false");
    if (e.stage !== void 0 && (!isStr(e.stage) || !STAGES.has(e.stage))) warn(`stage\u300C${String(e.stage)}\u300D\u4E0D\u5728\u4E94\u4E2A\u5173\u7CFB\u9636\u6BB5\u5185`);
    if (e.conditions !== void 0) validateConditions(e.conditions, `${at} conditions`, issues);
  });
  return issues;
}
function validateCharacters(raw) {
  if (!Array.isArray(raw)) return [{ level: "error", at: "characters", text: "\u6574\u4F53\u4E0D\u662F\u6570\u7EC4" }];
  const issues = [];
  raw.forEach((c, i) => {
    const at = `characters[${i}]${isObj(c) && isStr(c.id) ? " " + c.id : ""}`;
    const err = (text) => issues.push({ level: "error", at, text });
    const warn = (text) => issues.push({ level: "warn", at, text });
    if (!isObj(c)) {
      err("\u6761\u76EE\u4E0D\u662F\u5BF9\u8C61");
      return;
    }
    if (!isStr(c.id) || !c.id.trim()) err("\u7F3A\u5C11 id");
    if (!isStr(c.name) || !c.name.trim()) err("\u7F3A\u5C11 name");
    for (const k of ["shielding", "pollution", "paranoia", "brutality", "craving"]) {
      if (c[k] !== void 0 && !isNum(c[k])) warn(`${k} \u4E0D\u662F\u6570\u5B57`);
    }
    if (c.currentLocationId !== void 0 && !isStr(c.currentLocationId)) warn("currentLocationId \u4E0D\u662F\u5B57\u7B26\u4E32");
  });
  return issues;
}
function sanitizeCharacters(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((c) => isObj(c) && isStr(c.id) && !!c.id.trim() && isStr(c.name));
}
function validateLocations(raw, refs) {
  if (!Array.isArray(raw)) return [{ level: "error", at: "locations", text: "\u6574\u4F53\u4E0D\u662F\u6570\u7EC4" }];
  const encounterIds = refSet(refs?.encounterIds);
  const issues = [];
  raw.forEach((l, i) => {
    const at = `locations[${i}]${isObj(l) && isStr(l.id) ? " " + l.id : ""}`;
    const err = (text) => issues.push({ level: "error", at, text });
    const warn = (text) => issues.push({ level: "warn", at, text });
    if (!isObj(l)) {
      err("\u6761\u76EE\u4E0D\u662F\u5BF9\u8C61");
      return;
    }
    if (!isStr(l.id) || !l.id.trim()) err("\u7F3A\u5C11 id");
    if (!isStr(l.name) || !l.name.trim()) err("\u7F3A\u5C11 name");
    if (!isStr(l.zone)) warn("\u7F3A\u5C11 zone\uFF08\u5206\u533A\uFF09");
    if (!Array.isArray(l.actions)) {
      err("actions \u4E0D\u662F\u6570\u7EC4");
    } else {
      l.actions.forEach((a, j) => {
        const aat = `${at} \u884C\u52A8${j + 1}`;
        if (!isObj(a)) {
          issues.push({ level: "error", at: aat, text: "\u884C\u52A8\u4E0D\u662F\u5BF9\u8C61" });
          return;
        }
        if (!isStr(a.id) || !a.id.trim()) issues.push({ level: "error", at: aat, text: "\u884C\u52A8\u7F3A\u5C11 id\uFF08\u5267\u60C5 ACTION \u89E6\u53D1\u5668\u5F15\u7528\u5B83\uFF09" });
        if (!isStr(a.label)) issues.push({ level: "warn", at: aat, text: "\u884C\u52A8\u7F3A\u5C11 label" });
        if (a.staminaCost !== void 0 && !isNum(a.staminaCost)) issues.push({ level: "warn", at: aat, text: "staminaCost \u4E0D\u662F\u6570\u5B57" });
        if (a.condition !== void 0) validateConditions(a.condition, `${aat} condition`, issues);
        if (a.special !== void 0 && !isActionSpecial(a.special)) {
          issues.push({ level: "warn", at: aat, text: `special\u300C${String(a.special)}\u300D\u4E0D\u5728\u5141\u8BB8\u7684\u53D6\u503C\u5185\u2014\u2014\u5DF2\u6309\u666E\u901A\u884C\u52A8\u5904\u7406\uFF08\u8BE5\u5B57\u6BB5\u88AB\u5254\u9664\uFF09` });
        }
        if (a.cooldownHours !== void 0 && !isNum(a.cooldownHours)) {
          issues.push({ level: "warn", at: aat, text: "cooldownHours \u4E0D\u662F\u6570\u5B57\u2014\u2014\u8BE5\u5B57\u6BB5\u88AB\u5254\u9664" });
        }
        validateCombatLink(a, aat, encounterIds, issues);
      });
    }
  });
  return issues;
}
function sanitizeLocations(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((l) => isObj(l) && isStr(l.id) && !!l.id.trim() && isStr(l.name)).map((l) => {
    const actions = (Array.isArray(l.actions) ? l.actions : []).map((a) => {
      if (!isObj(a)) return a;
      if ((a.special === void 0 || isActionSpecial(a.special)) && (a.cooldownHours === void 0 || isNum(a.cooldownHours))) return a;
      const next = { ...a };
      if (a.special !== void 0 && !isActionSpecial(a.special)) delete next.special;
      if (a.cooldownHours !== void 0 && !isNum(a.cooldownHours)) delete next.cooldownHours;
      return next;
    });
    return { ...l, actions };
  });
}
var isIntIn = (v, min, max) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
var refSet = (it) => it === void 0 ? null : new Set(it);
function validateCalendar(raw, refs) {
  const characterIds = refSet(refs?.characterIds);
  const locationIds = refSet(refs?.locationIds);
  const eventIds = refSet(refs?.eventIds);
  if (!isObj(raw)) return [{ level: "error", at: "calendar", text: "\u6574\u4F53\u4E0D\u662F\u5BF9\u8C61" }];
  const issues = [];
  const err = (at, text) => issues.push({ level: "error", at, text });
  const warn = (at, text) => issues.push({ level: "warn", at, text });
  const seasons = raw["seasons"];
  if (!Array.isArray(seasons)) {
    err("calendar.seasons", "seasons \u4E0D\u662F\u6570\u7EC4\uFF08\u5B63\u8282\u8868\u7F3A\u5931\u4F1A\u8BA9\u5B63\u8282\u7C7B\u89C4\u5219\u5168\u90E8\u5931\u6548\uFF09");
  } else {
    if (seasons.length !== 4) {
      err("calendar.seasons", `seasons \u957F\u5EA6\u5FC5\u987B\u662F 4\uFF0C\u73B0\u5728\u662F ${seasons.length} \u2014\u2014 \u5B63\u8282\u6309\u300C\u6BCF 30 \u5929\u4E00\u6BB5\u300D\u53D6\u6A21\uFF0C\u957F\u5EA6\u53D8\u4E86\u6240\u6709\u5DF2\u914D\u65E5\u671F\u90FD\u4F1A\u6F02\u79FB`);
    }
    const seen = /* @__PURE__ */ new Set();
    seasons.forEach((s, i) => {
      const at = `calendar.seasons[${i}]`;
      if (!isObj(s)) {
        err(at, "\u5B63\u8282\u4E0D\u662F\u5BF9\u8C61");
        return;
      }
      if (!isStr(s.id) || !s.id.trim()) {
        err(at, "\u5B63\u8282\u7F3A\u5C11 id");
        return;
      }
      if (seen.has(s.id)) err(at, `\u5B63\u8282 id\u300C${s.id}\u300D\u91CD\u590D`);
      seen.add(s.id);
      if (!isStr(s.name) || !s.name.trim()) warn(at, `\u5B63\u8282 ${s.id} \u7F3A\u5C11 name`);
    });
  }
  const seasonIds = new Set(
    (Array.isArray(seasons) ? seasons : []).filter(isObj).map((s) => String(s.id))
  );
  const festivals = raw["festivals"];
  if (festivals !== void 0 && !Array.isArray(festivals)) {
    err("calendar.festivals", "festivals \u4E0D\u662F\u6570\u7EC4");
  } else if (Array.isArray(festivals)) {
    const seen = /* @__PURE__ */ new Set();
    festivals.forEach((f, i) => {
      const at = `calendar.festivals[${i}]`;
      if (!isObj(f)) {
        err(at, "\u8282\u65E5\u4E0D\u662F\u5BF9\u8C61");
        return;
      }
      if (!isStr(f.id) || !f.id.trim()) {
        err(at, "\u8282\u65E5\u7F3A\u5C11 id");
        return;
      }
      if (seen.has(f.id)) err(at, `\u8282\u65E5 id\u300C${f.id}\u300D\u91CD\u590D`);
      seen.add(f.id);
      if (!isStr(f.name) || !f.name.trim()) warn(at, `\u8282\u65E5 ${f.id} \u7F3A\u5C11 name`);
      if (!isIntIn(f.month, 1, 12)) err(at, `\u8282\u65E5 ${f.id} \u7684 month\u300C${String(f.month)}\u300D\u8D8A\u754C\uFF08\u5E94\u4E3A 1-12\uFF09`);
      if (!isIntIn(f.day, 1, 30)) err(at, `\u8282\u65E5 ${f.id} \u7684 day\u300C${String(f.day)}\u300D\u8D8A\u754C\uFF08\u5E94\u4E3A 1-30\uFF09`);
      if (f.durationDays !== void 0 && !isIntIn(f.durationDays, 1, 30)) {
        warn(at, `\u8282\u65E5 ${f.id} \u7684 durationDays \u4E0D\u662F 1-30 \u7684\u6574\u6570\uFF0C\u5DF2\u6309 1 \u5929\u5904\u7406`);
      }
    });
  }
  const festivalIds = new Set(
    (Array.isArray(festivals) ? festivals : []).filter(isObj).map((f) => String(f.id))
  );
  const schedules = raw["schedules"];
  if (schedules !== void 0 && !isObj(schedules)) {
    err("calendar.schedules", "schedules \u4E0D\u662F\u5BF9\u8C61\uFF08\u5E94\u4E3A\u300C\u89D2\u8272 id \u2192 \u89C4\u5219\u6570\u7EC4\u300D\uFF09");
  } else if (isObj(schedules)) {
    for (const [charId, rules] of Object.entries(schedules)) {
      const at = `calendar.schedules.${charId}`;
      if (characterIds && !characterIds.has(charId)) {
        warn(at, `\u4F5C\u606F\u6307\u5411\u4E86\u4E0D\u5B58\u5728\u7684\u89D2\u8272\u300C${charId}\u300D\uFF08\u89D2\u8272\u5DF2\u5220\uFF1F\u8FD9\u6761\u4F5C\u606F\u6C38\u8FDC\u4E0D\u4F1A\u751F\u6548\uFF09`);
      }
      if (!Array.isArray(rules)) {
        err(at, "\u89C4\u5219\u4E0D\u662F\u6570\u7EC4");
        continue;
      }
      rules.forEach((r, i) => {
        const rat = `${at}[${i}]`;
        if (!isObj(r)) {
          err(rat, "\u89C4\u5219\u4E0D\u662F\u5BF9\u8C61");
          return;
        }
        const hasLoc = isStr(r.locationId) && !!r.locationId.trim();
        if (!hasLoc && r.absent !== true) {
          err(rat, "\u89C4\u5219\u65E2\u6CA1\u6709 locationId \u4E5F\u6CA1\u6709 absent:true \u2014\u2014 \u5B83\u8BF4\u4E86\u300C\u4EC0\u4E48\u65F6\u5019\u300D\u5374\u6CA1\u8BF4\u300C\u4ED6\u5728\u54EA / \u5728\u4E0D\u5728\u300D");
        }
        if (hasLoc && locationIds && !locationIds.has(String(r.locationId))) {
          warn(rat, `\u5730\u70B9\u300C${String(r.locationId)}\u300D\u4E0D\u5B58\u5728\uFF0C\u8FD9\u6761\u89C4\u5219\u4F1A\u88AB\u5FFD\u7565`);
        }
        const w = r.when;
        if (w === void 0) return;
        if (!isObj(w)) {
          err(rat, "when \u4E0D\u662F\u5BF9\u8C61");
          return;
        }
        const wat = `${rat}.when`;
        if (w.fromHour !== void 0 && !isIntIn(w.fromHour, 0, 24)) err(wat, `fromHour\u300C${String(w.fromHour)}\u300D\u8D8A\u754C\uFF08\u5E94\u4E3A 0-24 \u7684\u6574\u6570\uFF09`);
        if (w.toHour !== void 0 && !isIntIn(w.toHour, 0, 24)) err(wat, `toHour\u300C${String(w.toHour)}\u300D\u8D8A\u754C\uFF08\u5E94\u4E3A 0-24 \u7684\u6574\u6570\uFF09`);
        if (Array.isArray(w.weekdays)) {
          w.weekdays.forEach((d, k) => {
            if (!isIntIn(d, 0, 6)) warn(`${wat}.weekdays[${k}]`, `\u66DC\u65E5\u300C${String(d)}\u300D\u8D8A\u754C\uFF08\u5E94\u4E3A 0-6\uFF09\uFF0C\u5DF2\u5254\u9664\u8FD9\u4E00\u9879`);
          });
        } else if (w.weekdays !== void 0) {
          warn(wat, "weekdays \u4E0D\u662F\u6570\u7EC4");
        }
        if (isStr(w.season) && seasonIds.size > 0 && !seasonIds.has(w.season)) {
          warn(wat, `\u5B63\u8282\u300C${w.season}\u300D\u4E0D\u5728 seasons \u91CC\uFF0C\u8FD9\u4E2A\u6761\u4EF6\u6C38\u8FDC\u4E0D\u4F1A\u6210\u7ACB`);
        }
        if (isStr(w.festivalId) && festivalIds.size > 0 && !festivalIds.has(w.festivalId)) {
          warn(wat, `\u8282\u65E5\u300C${w.festivalId}\u300D\u4E0D\u5728 festivals \u91CC\uFF0C\u8FD9\u4E2A\u6761\u4EF6\u6C38\u8FDC\u4E0D\u4F1A\u6210\u7ACB`);
        }
        if (Array.isArray(w.eventsCompleted)) {
          w.eventsCompleted.forEach((ev, k) => {
            if (!isStr(ev)) {
              warn(`${wat}.eventsCompleted[${k}]`, "\u4E8B\u4EF6 id \u4E0D\u662F\u5B57\u7B26\u4E32");
              return;
            }
            if (eventIds && !eventIds.has(ev)) {
              warn(`${wat}.eventsCompleted[${k}]`, `\u4E8B\u4EF6\u300C${ev}\u300D\u4E0D\u5B58\u5728\uFF0C\u8FD9\u4E2A\u6761\u4EF6\u6C38\u8FDC\u4E0D\u4F1A\u6210\u7ACB`);
            }
          });
        } else if (w.eventsCompleted !== void 0) {
          warn(wat, "eventsCompleted \u4E0D\u662F\u6570\u7EC4");
        }
        if (w.flags !== void 0 && !isObj(w.flags)) warn(wat, "flags \u4E0D\u662F\u5BF9\u8C61");
        if (w.minDay !== void 0 && !isNum(w.minDay)) warn(wat, "minDay \u4E0D\u662F\u6570\u5B57");
      });
    }
  }
  return issues;
}
function sanitizeCalendar(raw) {
  if (!isObj(raw)) return { seasons: [], festivals: [], schedules: {} };
  const seasonsRaw = Array.isArray(raw["seasons"]) ? raw["seasons"] : [];
  const seasons = seasonsRaw.filter((s) => isObj(s) && isStr(s.id) && !!s.id.trim() && isStr(s.name));
  while (seasons.length < 4) {
    const i = seasons.length;
    seasons.push({ id: `SEASON_${i + 1}`, name: `\u672A\u547D\u540D\u5B63\u8282${i + 1}` });
  }
  const festivalsRaw = Array.isArray(raw["festivals"]) ? raw["festivals"] : [];
  const festivals = festivalsRaw.filter((f) => isObj(f) && isStr(f.id) && !!f.id.trim() && isIntIn(f.month, 1, 12) && isIntIn(f.day, 1, 30));
  const schedulesRaw = isObj(raw["schedules"]) ? raw["schedules"] : {};
  const schedules = {};
  for (const [charId, rules] of Object.entries(schedulesRaw)) {
    if (!Array.isArray(rules)) continue;
    schedules[charId] = rules.map((r) => {
      if (!isObj(r)) return r;
      const next = { ...r };
      if (!isStr(r.locationId) && r.absent !== true) return next;
      const w = r.when;
      if (!isObj(w)) return next;
      const nw = { ...w };
      if (nw.weekdays !== void 0) {
        if (!Array.isArray(nw.weekdays)) delete nw.weekdays;
        else {
          const days = nw.weekdays.filter((d) => isIntIn(d, 0, 6));
          if (days.length > 0) nw.weekdays = days;
          else delete nw.weekdays;
        }
      }
      if (nw.fromHour !== void 0 && !isIntIn(nw.fromHour, 0, 24)) delete nw.fromHour;
      if (nw.toHour !== void 0 && !isIntIn(nw.toHour, 0, 24)) delete nw.toHour;
      next.when = nw;
      return next;
    });
  }
  return { ...raw, seasons, festivals, schedules };
}
var COMBAT_GLOBAL_KEYS = [
  "roundLimit",
  "successLine",
  "sootheBase",
  "empathyDiv",
  "cravingDiv",
  "shieldDiv",
  "sootheMin",
  "pacifyShieldCut",
  "pacifyBase",
  "pacifyCravingDiv",
  "guardReduce",
  "guardRecoverBase",
  "guardRecoverShieldDiv",
  "damageBase",
  "brutalityDiv",
  "shieldingDamageScale"
];
var COMBAT_GLOBAL_FLOATS = /* @__PURE__ */ new Set(["guardReduce"]);
var COMBAT_TIER_COUNT = 4;
var COMBAT_TIER_MAX_TOP = 100;
var COMBAT_REWARD_KEYS = [
  "pollutionDelta",
  "craving",
  "paranoia",
  "brutality",
  "playerEmpathy",
  "playerShielding",
  "playerMerit",
  "setFlags",
  "nextEventId",
  "timeCost"
];
var COMBAT_REWARD_BLOCKS = ["onWin", "onLoseSanity", "onLoseTimeout", "onRetreat"];
function validateCombats(raw) {
  if (!isObj(raw)) return [{ level: "error", at: "combats", text: "\u6574\u4F53\u4E0D\u662F\u5BF9\u8C61" }];
  const issues = [];
  const err = (at, text) => issues.push({ level: "error", at, text });
  if (!isNum(raw["version"])) err("combats.version", "version \u4E0D\u662F\u6570\u5B57\uFF08\u5E94\u4E3A 1\uFF09");
  const globals = raw["globals"];
  if (!isObj(globals)) {
    err("combats.globals", "globals \u4E0D\u662F\u5BF9\u8C61\uFF0817 \u4E2A\u7CFB\u6570\u5168\u90E8\u5FC5\u586B\uFF0C\u6CA1\u6709\u7F3A\u7701\u56DE\u9000\uFF09");
  } else {
    for (const key of COMBAT_GLOBAL_KEYS) {
      const v = globals[key];
      const at = `combats.globals.${key}`;
      if (!isNum(v)) {
        err(at, `${key} \u7F3A\u5931\u6216\u4E0D\u662F\u6570\u5B57\uFF0817 \u4E2A\u7CFB\u6570\u5168\u90E8\u5FC5\u586B\uFF0C\u7F3A\u4E86\u4E0D\u7528\u9ED8\u8BA4\u503C\u515C\u5E95\uFF09`);
        continue;
      }
      if (!COMBAT_GLOBAL_FLOATS.has(key) && !Number.isInteger(v)) {
        err(at, `${key}\u300C${String(v)}\u300D\u5FC5\u987B\u662F\u6574\u6570`);
      }
    }
  }
  const tiers = raw["tiers"];
  if (!Array.isArray(tiers)) {
    err("combats.tiers", "tiers \u4E0D\u662F\u6570\u7EC4\uFF08\u5206\u6863\u51B3\u5B9A\u6BCF\u56DE\u5408\u56DE\u6DA8\uFF0C\u7F3A\u5931\u4F1A\u8BA9\u6218\u6597\u65E0\u6CD5\u63A8\u8FDB\uFF09");
  } else {
    if (tiers.length !== COMBAT_TIER_COUNT) {
      err("combats.tiers", `tiers \u957F\u5EA6\u5FC5\u987B\u662F ${COMBAT_TIER_COUNT}\uFF0C\u73B0\u5728\u662F ${tiers.length} \u2014\u2014 \u5206\u6863\u6309\u300C\u4E0A\u754C\u4ECE\u5C0F\u5230\u5927\u300D\u67E5\u8868\uFF0C\u957F\u5EA6\u53D8\u4E86\u6240\u6709\u5DF2\u914D\u6570\u503C\u90FD\u4F1A\u6F02\u79FB`);
    }
    let prev = -Infinity;
    tiers.forEach((t, i) => {
      const at = `combats.tiers[${i}]`;
      if (!isObj(t)) {
        err(at, "\u5206\u6863\u4E0D\u662F\u5BF9\u8C61");
        return;
      }
      if (!isNum(t.maxPollution)) {
        err(at, "maxPollution \u7F3A\u5931\u6216\u4E0D\u662F\u6570\u5B57");
        return;
      }
      if (!isNum(t.regen)) err(at, "regen \u7F3A\u5931\u6216\u4E0D\u662F\u6570\u5B57");
      if (!isStr(t.label) || !t.label.trim()) err(at, "label \u7F3A\u5931\u6216\u4E0D\u662F\u975E\u7A7A\u5B57\u7B26\u4E32");
      if (t.maxPollution <= prev) {
        err(at, `maxPollution\u300C${String(t.maxPollution)}\u300D\u5FC5\u987B\u4E25\u683C\u5927\u4E8E\u4E0A\u4E00\u6863\uFF08${prev === -Infinity ? "\u65E0" : String(prev)}\uFF09\u2014\u2014 \u4E0D\u9012\u589E\u7684\u8BDD\u67E5\u8868\u4F1A\u547D\u4E2D\u9519\u8BEF\u7684\u56DE\u6DA8\u91CF`);
      }
      prev = t.maxPollution;
    });
    const last = tiers.filter(isObj).pop();
    if (last && last.maxPollution !== COMBAT_TIER_MAX_TOP) {
      err("combats.tiers", `\u6700\u540E\u4E00\u6863\u7684 maxPollution \u5FC5\u987B\u662F ${COMBAT_TIER_MAX_TOP}\uFF08\u4FB5\u8680\u5EA6\u4E0A\u9650\uFF09\uFF0C\u73B0\u5728\u662F ${String(last.maxPollution)}`);
    }
  }
  const encounters = raw["encounters"];
  if (encounters !== void 0 && !Array.isArray(encounters)) {
    err("combats.encounters", "encounters \u4E0D\u662F\u6570\u7EC4");
  } else if (Array.isArray(encounters)) {
    const seen = /* @__PURE__ */ new Set();
    encounters.forEach((e, i) => {
      const at = `combats.encounters[${i}]${isObj(e) && isStr(e.id) ? " " + e.id : ""}`;
      if (!isObj(e)) {
        err(at, "\u6761\u76EE\u4E0D\u662F\u5BF9\u8C61");
        return;
      }
      if (!isStr(e.id) || !e.id.trim()) err(at, "\u7F3A\u5C11 id\uFF08\u5FC5\u586B\uFF0C\u4E8B\u4EF6\u9009\u9879\u5F15\u7528\u5168\u9760\u5B83\uFF09");
      else if (seen.has(e.id)) err(at, `id\u300C${e.id}\u300D\u91CD\u590D\uFF08\u8FD0\u884C\u65F6\u53EA\u6709\u7B2C\u4E00\u6761\u4F1A\u88AB\u4F7F\u7528\uFF0C\u5176\u4F59\u6210\u4E3A\u6B7B\u5185\u5BB9\uFF09`);
      else seen.add(e.id);
      if (!isStr(e.characterId) || !e.characterId.trim()) err(at, "\u7F3A\u5C11 characterId");
      if (!isStr(e.title) || !e.title.trim()) err(at, "\u7F3A\u5C11 title");
      if (!isStr(e.startNarrative)) err(at, "startNarrative \u4E0D\u662F\u5B57\u7B26\u4E32");
      const entry = e.entry;
      if (!isObj(entry)) {
        err(`${at}.entry`, "entry \u4E0D\u662F\u5BF9\u8C61\uFF08\u7F3A\u5C11\u5165\u573A\u95E8\u69DB\uFF0C\u8FD9\u573A\u5C06\u6C38\u8FDC\u65E0\u6CD5\u88AB\u89E6\u53D1\uFF09");
      } else {
        if (!isStr(entry.locationId) || !entry.locationId.trim()) err(`${at}.entry.locationId`, "\u7F3A\u5C11 locationId");
        if (!isNum(entry.minPollution)) err(`${at}.entry.minPollution`, "minPollution \u7F3A\u5931\u6216\u4E0D\u662F\u6570\u5B57");
        if (!isNum(entry.minSanity)) err(`${at}.entry.minSanity`, "minSanity \u7F3A\u5931\u6216\u4E0D\u662F\u6570\u5B57");
        if (entry.chance !== void 0) {
          const cAt = `${at}.entry.chance`;
          const cv = entry.chance;
          if (!isNum(cv)) {
            err(cAt, `chance\u300C${String(cv)}\u300D\u4E0D\u662F\u6709\u9650\u6570\u5B57\u2014\u2014\u968F\u673A\u6982\u7387\u5FC5\u987B\u662F 0\u20131 \u4E4B\u95F4\u7684\u5C0F\u6570`);
          } else if (cv === 0) {
            err(cAt, "chance \u4E3A 0 \u662F\u975E\u6CD5\u7684\uFF1A\u300C\u6982\u7387 0\u300D\u4E0E\u300C\u8FD9\u4E2A\u5730\u70B9\u4E0D\u6302\u6218\u6597\u300D\u8868\u8FBE\u540C\u4E00\u4EF6\u4E8B\uFF0C\u4E24\u5957\u5199\u6CD5\u4F1A\u9759\u9ED8\u53D8\u6210\u53E6\u4E00\u4E2A\u6E38\u620F\u3002\u8981\u8BA9\u906D\u9047\u4E0D\u53C2\u4E0E\u968F\u673A\uFF0C\u76F4\u63A5\u5220\u6389 chance \u5B57\u6BB5");
          } else if (cv < 0 || cv > 1) {
            err(cAt, `chance\u300C${cv}\u300D\u5FC5\u987B\u5728 0\uFF08\u4E0D\u542B\uFF09\u5230 1 \u4E4B\u95F4`);
          }
        }
      }
      const rewards = e.rewards;
      if (!isObj(rewards)) {
        err(`${at}.rewards`, "rewards \u4E0D\u662F\u5BF9\u8C61\uFF08\u5E94\u4E3A onWin / onLoseSanity / onLoseTimeout / onRetreat \u56DB\u5757\uFF09");
      } else {
        for (const block of COMBAT_REWARD_BLOCKS) {
          const b = rewards[block];
          const bat = `${at}.rewards.${block}`;
          if (!isObj(b)) {
            err(bat, `\u7ED3\u7B97\u5757 ${block} \u7F3A\u5931\u6216\u4E0D\u662F\u5BF9\u8C61`);
            continue;
          }
          for (const key of COMBAT_REWARD_KEYS) {
            const v = b[key];
            if (key === "setFlags") {
              if (!isObj(v)) err(`${bat}.${key}`, "setFlags \u4E0D\u662F\u5BF9\u8C61\uFF08\u952E\u4E3A flag \u540D\uFF09");
            } else if (key === "nextEventId") {
              if (v !== null && !isStr(v)) err(`${bat}.${key}`, "nextEventId \u5FC5\u987B\u662F\u5B57\u7B26\u4E32\u6216 null");
            } else if (!isNum(v)) {
              err(`${bat}.${key}`, `${key} \u7F3A\u5931\u6216\u4E0D\u662F\u6570\u5B57\uFF08\u5341\u9879\u5168\u586B\uFF0C\u4E0D\u505A\u300C\u7F3A\u4E86\u5C31\u4E0D\u6539\u300D\u7684\u7F3A\u7701\u515C\u5E95\uFF09`);
            }
          }
        }
      }
    });
  }
  return issues;
}
function sanitizeCombats(raw) {
  if (!isObj(raw)) return { version: 1, globals: {}, tiers: [], encounters: [] };
  const tiersRaw = Array.isArray(raw["tiers"]) ? raw["tiers"] : [];
  const tiers = tiersRaw.filter((t) => isObj(t) && isNum(t.maxPollution) && isNum(t.regen) && isStr(t.label));
  const encountersRaw = Array.isArray(raw["encounters"]) ? raw["encounters"] : [];
  const encounters = encountersRaw.filter((e) => isObj(e) && isStr(e.id) && !!e.id.trim()).map((e) => {
    const next = { ...e };
    if (next.entry !== void 0 && !isObj(next.entry)) delete next.entry;
    if (next.rewards !== void 0 && !isObj(next.rewards)) delete next.rewards;
    return next;
  });
  return { ...raw, tiers, encounters };
}
var TIDE_GLOBAL_KEYS = [
  "base",
  "kCraving",
  "kEmpathy",
  "kParanoia",
  "kPollution",
  "tierObey",
  "tierDiscount",
  "teamSize",
  "roundLimit",
  "lineInit",
  "prepWindowDays",
  "masteryOn",
  "masteryW1",
  "masteryW2"
];
var TIDE_GLOBAL_FLOATS = /* @__PURE__ */ new Set(["kCraving", "kEmpathy", "kParanoia", "kPollution", "masteryW1", "masteryW2"]);
var TIDE_COMMANDS = /* @__PURE__ */ new Set(["STRIKE", "GUARD", "SOOTHE", "RETREAT"]);
var TIDE_DEFY_KINDS = /* @__PURE__ */ new Set(["WASTE", "SELF_POLLUTION", "FRIENDLY_FIRE"]);
var TIDE_PATTERNS = /* @__PURE__ */ new Set(["BITE", "MIST", "SHRIEK"]);
var TIDE_POSITIONS = /* @__PURE__ */ new Set(["FRONT", "MID", "REAR"]);
var TIDE_REWARD_BLOCKS = ["onWin", "onLoseSanity", "onLoseLine", "onLoseTimeout", "onRetreat"];
var hasPollutionChange = (changes) => Array.isArray(changes) && changes.some((c) => isObj(c) && c["stat"] === "pollution");
function validateTides(raw, refs) {
  if (!isObj(raw)) return [{ level: "error", at: "tides", text: "\u6574\u4F53\u4E0D\u662F\u5BF9\u8C61" }];
  const issues = [];
  const err = (at, text) => issues.push({ level: "error", at, text });
  const warn = (at, text) => issues.push({ level: "warn", at, text });
  const charIds = refs?.characterIds ? new Set(refs.characterIds) : null;
  if (!isNum(raw["version"])) err("tides.version", "version \u4E0D\u662F\u6570\u5B57\uFF08\u5E94\u4E3A 1\uFF09");
  const globals = raw["globals"];
  if (!isObj(globals)) {
    err("tides.globals", "globals \u4E0D\u662F\u5BF9\u8C61\uFF0814 \u4E2A\u53C2\u6570\u5168\u90E8\u5FC5\u586B\uFF0C\u6CA1\u6709\u7F3A\u7701\u56DE\u9000\uFF09");
  } else {
    for (const key of TIDE_GLOBAL_KEYS) {
      const v = globals[key];
      const at = `tides.globals.${key}`;
      if (key === "masteryOn") {
        if (!isBool(v)) err(at, "masteryOn \u7F3A\u5931\u6216\u4E0D\u662F\u5E03\u5C14\u503C");
        continue;
      }
      if (!isNum(v)) {
        err(at, `${key} \u7F3A\u5931\u6216\u4E0D\u662F\u6570\u5B57`);
        continue;
      }
      if (!TIDE_GLOBAL_FLOATS.has(key) && !Number.isInteger(v)) err(at, `${key}\u300C${String(v)}\u300D\u5FC5\u987B\u662F\u6574\u6570`);
    }
    if (isNum(globals["tierObey"]) && isNum(globals["tierDiscount"]) && globals["tierObey"] <= globals["tierDiscount"]) {
      err("tides.globals", `tierObey(${String(globals["tierObey"])}) \u5FC5\u987B\u4E25\u683C\u5927\u4E8E tierDiscount(${String(globals["tierDiscount"])})`);
    }
  }
  const bondTiers = raw["bondTiers"];
  if (!Array.isArray(bondTiers)) {
    err("tides.bondTiers", "bondTiers \u4E0D\u662F\u6570\u7EC4\uFF08\u7F81\u7ECA\u5206\u6863\u8868\u51B3\u5B9A\u5F3A\u5EA6\u7CFB\u6570\uFF09");
  } else {
    if (bondTiers.length === 0) err("tides.bondTiers", "bondTiers \u4E3A\u7A7A\uFF08\u597D\u611F\u5206\u6863\u7F3A\u5931\uFF0CstrengthOf \u4F1A\u8BFB\u4E0D\u5230\u7CFB\u6570\uFF09");
    let prev = -Infinity;
    bondTiers.forEach((t, i) => {
      const at = `tides.bondTiers[${i}]`;
      if (!isObj(t)) {
        err(at, "\u5206\u6863\u4E0D\u662F\u5BF9\u8C61");
        return;
      }
      if (Object.prototype.hasOwnProperty.call(t, "obeyBonus")) {
        err(at, "\u51FA\u73B0\u4E86 obeyBonus \u5B57\u6BB5\u2014\u2014\u7F81\u7ECA\u670D\u4ECE\u52A0\u6210\u5DF2\u5728\u7B2C\u4E94\u8F6E\u62CD\u677F\u5220\u9664\uFF0C\u672C\u6863\u53EA\u80FD\u6709 minCraving/label/strengthScale");
      }
      if (!isNum(t["minCraving"])) {
        err(at, "minCraving \u7F3A\u5931\u6216\u4E0D\u662F\u6570\u5B57");
        return;
      }
      if (!isStr(t["label"]) || !t["label"].trim()) err(at, "label \u7F3A\u5931\u6216\u4E0D\u662F\u975E\u7A7A\u5B57\u7B26\u4E32");
      if (!isNum(t["strengthScale"])) err(at, `strengthScale\u300C${String(t["strengthScale"])}\u300D\u4E0D\u662F\u5408\u6CD5\u6570\u5B57\uFF08\u7981 undefined/NaN\uFF09`);
      if (t["minCraving"] <= prev) err(at, `minCraving\u300C${String(t["minCraving"])}\u300D\u5FC5\u987B\u4E25\u683C\u5927\u4E8E\u4E0A\u4E00\u6863\uFF08${prev === -Infinity ? "\u65E0" : String(prev)}\uFF09`);
      prev = t["minCraving"];
    });
  }
  const defyBehaviors = raw["defyBehaviors"];
  if (!isObj(defyBehaviors)) {
    err("tides.defyBehaviors", "defyBehaviors \u4E0D\u662F\u5BF9\u8C61\uFF08\u5E94\u4E3A\u300C\u6307\u4EE4_\u6863 \u2192 \u884C\u4E3A\u300D\u8868\uFF09");
  } else {
    for (const [key, b] of Object.entries(defyBehaviors)) {
      const at = `tides.defyBehaviors.${key}`;
      if (!/^(STRIKE|GUARD|SOOTHE|RETREAT)_(OBEY|DISCOUNT|DEFY)$/.test(key)) {
        warn(at, `\u952E\u300C${key}\u300D\u4E0D\u662F\u300C\u6307\u4EE4_\u6863\u300D\u683C\u5F0F\uFF08STRIKE_OBEY \u7B49\uFF09\uFF0C\u5F15\u64CE\u6309\u8BE5\u683C\u5F0F\u67E5\u8868\uFF0C\u8FD9\u6761\u53EF\u80FD\u6C38\u8FDC\u8BFB\u4E0D\u5230`);
      }
      if (!isObj(b)) {
        err(at, "\u884C\u4E3A\u4E0D\u662F\u5BF9\u8C61");
        continue;
      }
      if (!isStr(b["kind"]) || !TIDE_DEFY_KINDS.has(b["kind"])) err(at, `kind\u300C${String(b["kind"])}\u300D\u4E0D\u662F WASTE/SELF_POLLUTION/FRIENDLY_FIRE`);
      if (!Array.isArray(b["changes"])) err(at, "changes \u4E0D\u662F\u6570\u7EC4");
      if (!isStr(b["log"])) warn(at, "log \u4E0D\u662F\u5B57\u7B26\u4E32\uFF08\u6297\u547D\u53F0\u8BCD\u663E\u793A\u4F1A\u4E3A\u7A7A\uFF09");
    }
  }
  const sootheRules = raw["sootheRules"];
  if (!isObj(sootheRules)) {
    err("tides.sootheRules", "sootheRules \u4E0D\u662F\u5BF9\u8C61\uFF08\u6218\u573A\u758F\u5BFC\u89C4\u5219\u886813\u7F3A\u5931\uFF09");
  } else {
    const wr = sootheRules["sootheWindowRounds"];
    if (!isIntIn(wr, 1, 6)) {
      err("tides.sootheRules.sootheWindowRounds", `sootheWindowRounds\u300C${String(wr)}\u300D\u5FC5\u987B\u662F 1\u20136 \u7684\u6574\u6570\uFF08\u786C\u4E0A\u9650 6\uFF0Cv2.1 \u653E\u5BBD\uFF09`);
    }
    if (!isNum(sootheRules["soothePerRound"]) || sootheRules["soothePerRound"] <= 0) {
      err("tides.sootheRules.soothePerRound", "soothePerRound \u5FC5\u987B\u662F\u6B63\u6570\uFF08\u6BCF\u56DE\u5408\u964D\u5E45\uFF09");
    } else if (sootheRules["soothePerRound"] < 8 || sootheRules["soothePerRound"] > 15) {
      warn("tides.sootheRules.soothePerRound", `soothePerRound\u300C${sootheRules["soothePerRound"]}\u300D\u4E0D\u5728\u5EFA\u8BAE\u533A\u95F4 8\u201315`);
    }
    if (!isNum(sootheRules["sootheStaminaCost"]) || sootheRules["sootheStaminaCost"] < 0) {
      err("tides.sootheRules.sootheStaminaCost", "sootheStaminaCost \u5FC5\u987B\u662F\u975E\u8D1F\u6570\uFF08\u758F\u5BFC\u4F53\u529B\u6210\u672C\uFF09");
    }
    if (!isNum(sootheRules["sootheObeyBonus"]) || sootheRules["sootheObeyBonus"] < 0) {
      err("tides.sootheRules.sootheObeyBonus", "sootheObeyBonus \u5FC5\u987B\u662F\u975E\u8D1F\u6570\uFF08\u7A97\u53E3\u671F\u670D\u4ECE\u52A0\u6210\uFF09");
    }
  }
  const pollutionRising = raw["pollutionRising"];
  if (!isObj(pollutionRising)) {
    err("tides.pollutionRising", "pollutionRising \u4E0D\u662F\u5BF9\u8C61\uFF08\u4FB5\u8680\u4E0A\u5347\u4E0E\u5931\u80FD\u9608\u503C\u886814\u7F3A\u5931\uFF09");
  } else {
    if (!isNum(pollutionRising["biteGain"]) || pollutionRising["biteGain"] <= 0) {
      err("tides.pollutionRising.biteGain", "biteGain \u5FC5\u987B\u662F\u6B63\u6570\uFF08\u6495\u54AC\u4FB5\u8680\u589E\u5E45\uFF09");
    }
    if (!isNum(pollutionRising["mistGain"]) || pollutionRising["mistGain"] <= 0) {
      err("tides.pollutionRising.mistGain", "mistGain \u5FC5\u987B\u662F\u6B63\u6570\uFF08\u4FB5\u8680\u96FE\u589E\u5E45\uFF09");
    }
    const dt = pollutionRising["disableThreshold"];
    if (!isNum(dt) || dt < 0 || dt > 100) {
      err("tides.pollutionRising.disableThreshold", `disableThreshold\u300C${String(dt)}\u300D\u8D8A\u754C\uFF08\u5E94\u4E3A 0\u2013100\uFF09`);
    }
    if (!isNum(pollutionRising["pollutionMin"]) || !isNum(pollutionRising["pollutionMax"])) {
      err("tides.pollutionRising", "pollutionMin/pollutionMax \u5FC5\u987B\u662F\u6570\u5B57\uFF08\u4FB5\u8680\u4E0A\u4E0B\u9650\uFF09");
    } else if (pollutionRising["pollutionMin"] >= pollutionRising["pollutionMax"]) {
      err("tides.pollutionRising", "pollutionMin \u5FC5\u987B\u5C0F\u4E8E pollutionMax");
    }
  }
  const forms = raw["forms"];
  if (!Array.isArray(forms)) {
    err("tides.forms", "forms \u4E0D\u662F\u6570\u7EC4\uFF08\u886815 \u6218\u672F\u9635\u7CFB\u6570\u7F3A\u5931\uFF0C\u4E24\u5C42\u6307\u4EE4\u65E0\u6CD5\u7ED3\u7B97\uFF09");
  } else {
    const FORM_KEYS = ["outputScale", "outputRoleBonus", "lineDamageScale", "sanityScale", "pollutionScale", "defyDrag", "defySanityScale", "holdPollutionScale"];
    const seenForms = /* @__PURE__ */ new Set();
    forms.forEach((f, i) => {
      const fat = `tides.forms[${i}]`;
      if (!isObj(f)) {
        err(fat, "\u6218\u672F\u9635\u4E0D\u662F\u5BF9\u8C61");
        return;
      }
      if (!isStr(f["formId"]) || !["ASSAULT", "AEGIS", "SKIRMISH"].includes(f["formId"])) {
        err(fat, `formId\u300C${String(f["formId"])}\u300D\u4E0D\u662F ASSAULT/AEGIS/SKIRMISH`);
      } else if (seenForms.has(f["formId"])) {
        err(fat, `formId\u300C${f["formId"]}\u300D\u91CD\u590D`);
      } else seenForms.add(f["formId"]);
      if (!isStr(f["name"]) || !f["name"].trim()) err(fat, "name \u7F3A\u5931\uFF08UI \u9635\u6309\u94AE\u6587\u6848\uFF09");
      if (!isBool(f["tutorialUnlocked"])) err(fat, "tutorialUnlocked \u7F3A\u5931\u6216\u4E0D\u662F\u5E03\u5C14\u503C");
      for (const key of FORM_KEYS) {
        if (!isNum(f[key]) || f[key] <= 0) err(`${fat}.${key}`, `${key} \u7F3A\u5931\u6216\u4E0D\u662F\u6B63\u6570\uFF08\u6218\u672F\u9635\u6548\u679C\u6570\u636E\u5316\uFF0C\u7F3A\u4E86\u5F15\u64CE\u56DE\u7F3A\u7701\uFF09`);
      }
    });
    for (const need of ["ASSAULT", "AEGIS", "SKIRMISH"]) {
      if (!seenForms.has(need)) err("tides.forms", `\u7F3A\u5C11\u6218\u672F\u9635 ${need} \u7684\u7CFB\u6570\u884C`);
    }
  }
  const ROLE_KEYS = ["outputRoleMinBrutality", "guardRoleMaxPollution", "guardRoleMaxParanoia", "synergyMinCraving"];
  const roleThresholds = raw["roleThresholds"];
  if (!isObj(roleThresholds)) {
    err("tides.roleThresholds", "roleThresholds \u4E0D\u662F\u5BF9\u8C61\uFF08\u886815b \u5B9A\u4F4D\u9608\u503C\u7F3A\u5931\uFF09");
  } else {
    for (const key of ROLE_KEYS) {
      const v = roleThresholds[key];
      if (!isNum(v) || v < 0 || v > 100) err(`tides.roleThresholds.${key}`, `${key}\u300C${String(v)}\u300D\u7F3A\u5931\u6216\u8D8A\u754C\uFF080\u2013100\uFF09`);
    }
  }
  const SYNERGY_KEYS = ["pincerScale", "pincerSynergyBonus", "doubleSootheMaxTargets", "rotatePollutionScale", "steadyReduce", "steadyGuardBonus", "soloLineHit"];
  const synergy = raw["synergy"];
  if (!isObj(synergy)) {
    err("tides.synergy", "synergy \u4E0D\u662F\u5BF9\u8C61\uFF08\u886816 \u534F\u540C\u6218\u672F\u914D\u7F6E\u7F3A\u5931\uFF09");
  } else {
    for (const key of SYNERGY_KEYS) {
      const v = synergy[key];
      if (!isNum(v) || v < 0) err(`tides.synergy.${key}`, `${key}\u300C${String(v)}\u300D\u7F3A\u5931\u6216\u4E3A\u8D1F\u6570`);
    }
  }
  const hpConfig = raw["hpConfig"];
  if (!isObj(hpConfig)) {
    err("tides.hpConfig", "hpConfig \u4E0D\u662F\u5BF9\u8C61\uFF08\u886817 \u603B\u8840\u6761\u5448\u73B0\u914D\u7F6E\u7F3A\u5931\uFF09");
  } else {
    if (!isStr(hpConfig["presentationMode"]) || !["AGGREGATE", "WAVE_LOCAL"].includes(hpConfig["presentationMode"])) {
      err("tides.hpConfig.presentationMode", `presentationMode\u300C${String(hpConfig["presentationMode"])}\u300D\u4E0D\u662F AGGREGATE/WAVE_LOCAL`);
    }
    if (!isNum(hpConfig["perUnit"]) || hpConfig["perUnit"] <= 0) {
      err("tides.hpConfig.perUnit", "perUnit \u5FC5\u987B\u662F\u6B63\u6570\uFF08\u5269\u4F59\u866B\u91CF\u6298\u7B97\u5206\u6BCD\uFF09");
    }
    if (!isStr(hpConfig["waveBannerTemplate"])) err("tides.hpConfig.waveBannerTemplate", "waveBannerTemplate \u4E0D\u662F\u5B57\u7B26\u4E32");
  }
  const logConfig = raw["logConfig"];
  if (!isObj(logConfig)) {
    err("tides.logConfig", "logConfig \u4E0D\u662F\u5BF9\u8C61\uFF08\u886818 \u65E5\u5FD7\u5C42\u7EA7\u914D\u7F6E\u7F3A\u5931\uFF09");
  } else {
    const logEvents = logConfig["logEvents"];
    const floatEvents = logConfig["floatEvents"];
    if (!Array.isArray(logEvents) || logEvents.some((e) => !isStr(e) || !e.trim())) {
      err("tides.logConfig.logEvents", "logEvents \u5FC5\u987B\u662F\u975E\u7A7A\u5B57\u7B26\u4E32\u6570\u7EC4");
    }
    if (!Array.isArray(floatEvents) || floatEvents.some((e) => !isStr(e) || !e.trim())) {
      err("tides.logConfig.floatEvents", "floatEvents \u5FC5\u987B\u662F\u975E\u7A7A\u5B57\u7B26\u4E32\u6570\u7EC4");
    }
    if (Array.isArray(logEvents) && Array.isArray(floatEvents)) {
      const dup = logEvents.filter((e) => floatEvents.includes(e));
      if (dup.length) err("tides.logConfig", `\u540C\u4E00\u4E8B\u4EF6\u540C\u65F6\u51FA\u73B0\u5728 logEvents \u4E0E floatEvents\uFF08\u4E24\u6E05\u5355\u4E92\u65A5\uFF09\uFF1A${dup.join(" / ")}`);
    }
    if (!isNum(logConfig["logLineMaxLength"]) || logConfig["logLineMaxLength"] <= 0) {
      err("tides.logConfig.logLineMaxLength", "logLineMaxLength \u5FC5\u987B\u662F\u6B63\u6570");
    }
  }
  const tides = raw["tides"];
  if (!Array.isArray(tides)) {
    err("tides.tides", "tides \u4E0D\u662F\u6570\u7EC4\uFF08\u6BCF\u6708\u866B\u6F6E\u914D\u7F6E\u5217\u8868\uFF09");
  } else {
    const seen = /* @__PURE__ */ new Set();
    const disableThreshold = isObj(pollutionRising) && isNum(pollutionRising["disableThreshold"]) ? pollutionRising["disableThreshold"] : null;
    tides.forEach((tide, i) => {
      const at = `tides.tides[${i}]${isObj(tide) && isStr(tide["id"]) ? " " + tide["id"] : ""}`;
      if (!isObj(tide)) {
        err(at, "\u6761\u76EE\u4E0D\u662F\u5BF9\u8C61");
        return;
      }
      if (!isStr(tide["id"]) || !tide["id"].trim()) err(at, "\u7F3A\u5C11 id");
      else if (seen.has(tide["id"])) err(at, `id\u300C${tide["id"]}\u300D\u91CD\u590D\uFF08\u8FD0\u884C\u65F6\u53EA\u6709\u7B2C\u4E00\u6761\u4F1A\u88AB\u4F7F\u7528\uFF09`);
      else seen.add(tide["id"]);
      if (!isStr(tide["title"]) || !tide["title"].trim()) warn(at, "\u7F3A\u5C11 title");
      for (const key of ["tutorial", "isMain"]) {
        if (!isBool(tide[key])) err(`${at}.${key}`, `${key} \u7F3A\u5931\u6216\u4E0D\u662F\u5E03\u5C14\u503C`);
      }
      if (!isNum(tide["minDay"]) || tide["minDay"] < 1) err(`${at}.minDay`, "minDay \u5FC5\u987B\u662F \u22651 \u7684\u6570\u5B57");
      const strength = tide["strength"];
      if (!isObj(strength)) {
        err(`${at}.strength`, "strength \u4E0D\u662F\u5BF9\u8C61");
      } else {
        for (const key of ["waveCount", "durabilityPerWave", "attackScale"]) {
          if (!isNum(strength[key]) || strength[key] <= 0) err(`${at}.strength.${key}`, `${key} \u5FC5\u987B\u662F\u6B63\u6570`);
        }
      }
      const elig = tide["eligibility"];
      if (!isObj(elig)) {
        err(`${at}.eligibility`, "eligibility \u4E0D\u662F\u5BF9\u8C61");
      } else {
        for (const key of ["minCraving", "maxPollution", "maxParanoia"]) {
          if (!isNum(elig[key])) err(`${at}.eligibility.${key}`, `${key} \u5FC5\u987B\u662F\u6570\u5B57`);
        }
      }
      const waves = tide["waves"];
      if (!Array.isArray(waves)) {
        err(`${at}.waves`, "waves \u4E0D\u662F\u6570\u7EC4");
      } else {
        if (isObj(strength) && isNum(strength["waveCount"]) && waves.length !== strength["waveCount"]) {
          warn(`${at}.waves`, `waves \u957F\u5EA6(${waves.length}) \u4E0E strength.waveCount(${String(strength["waveCount"])}) \u4E0D\u4E00\u81F4`);
        }
        waves.forEach((w, j) => {
          const wat = `${at}.waves[${j}]`;
          if (!isObj(w)) {
            err(wat, "\u6CE2\u6B21\u4E0D\u662F\u5BF9\u8C61");
            return;
          }
          if (!isStr(w["pattern"]) || !TIDE_PATTERNS.has(w["pattern"])) {
            err(wat, `pattern\u300C${String(w["pattern"])}\u300D\u4E0D\u662F BITE/MIST/SHRIEK`);
          }
          if (!isNum(w["durability"])) err(wat, "durability \u4E0D\u662F\u6570\u5B57");
        });
      }
      const checkCharKeys = (map, label) => {
        if (!isObj(map)) {
          err(`${at}.${label}`, `${label} \u4E0D\u662F\u5BF9\u8C61\uFF08\u5E94\u4E3A\u300C\u89D2\u8272 id \u2192 \u914D\u7F6E\u300D\uFF09`);
          return;
        }
        for (const [cid] of Object.entries(map)) {
          if (!cid.trim()) err(`${at}.${label}`, "\u51FA\u73B0\u4E86\u7A7A\u7684\u89D2\u8272 id \u952E");
          if (charIds && !charIds.has(cid)) warn(`${at}.${label}.${cid}`, `\u89D2\u8272\u300C${cid}\u300D\u5728 characters.json \u91CC\u4E0D\u5B58\u5728\u2014\u2014\u8FD9\u6761\u914D\u7F6E\u662F\u5B64\u513F\uFF08\u89D2\u8272\u88AB\u5220\u65F6\u7F16\u8F91\u5668\u4F1A\u7EA7\u8054\u6E05\u7406\uFF09`);
        }
      };
      checkCharKeys(tide["eligibilityOverrides"], "eligibilityOverrides");
      const to = tide["tutorialOverrides"];
      checkCharKeys(to, "tutorialOverrides");
      if (isObj(to)) {
        for (const [cid, ov] of Object.entries(to)) {
          const oat = `${at}.tutorialOverrides.${cid}`;
          if (!isObj(ov)) {
            err(oat, "\u8986\u76D6\u9879\u4E0D\u662F\u5BF9\u8C61");
            continue;
          }
          if (ov["forceCommand"] !== void 0 && (!isStr(ov["forceCommand"]) || !TIDE_COMMANDS.has(ov["forceCommand"]))) {
            err(oat, `forceCommand\u300C${String(ov["forceCommand"])}\u300D\u4E0D\u662F STRIKE/GUARD/SOOTHE/RETREAT`);
          }
          if (ov["obeyOverride"] !== void 0 && (!isNum(ov["obeyOverride"]) || ov["obeyOverride"] < 0 || ov["obeyOverride"] > 100)) {
            err(oat, `obeyOverride\u300C${String(ov["obeyOverride"])}\u300D\u8D8A\u754C\uFF08\u5E94\u4E3A 0\u2013100\uFF09`);
          }
          if (ov["pollutionOverride"] !== void 0 && (!isNum(ov["pollutionOverride"]) || ov["pollutionOverride"] < 0 || ov["pollutionOverride"] > 100)) {
            err(oat, `pollutionOverride\u300C${String(ov["pollutionOverride"])}\u300D\u8D8A\u754C\uFF08\u5E94\u4E3A 0\u2013100\uFF09`);
          }
          if (ov["sootheTeachingTarget"] === true && isObj(pollutionRising)) {
            if (!isNum(ov["pollutionOverride"]) || disableThreshold !== null && ov["pollutionOverride"] < disableThreshold) {
              err(oat, `\u6807\u4E86 sootheTeachingTarget \u4F46 pollutionOverride\u300C${String(ov["pollutionOverride"])}\u300D< disableThreshold(${String(disableThreshold)})\u2014\u2014\u5F00\u5C40\u65E0\u6CD5\u5931\u80FD\uFF0C\u758F\u5BFC\u6559\u5B66\u6F14\u4E0D\u6210`);
            }
          }
        }
      }
      if (tide["tutorial"] === true) {
        const ts = tide["tutorialSetup"];
        if (!isObj(ts)) {
          err(`${at}.tutorialSetup`, "tutorial=true \u4F46\u7F3A\u5C11 tutorialSetup\uFF08\u56FA\u5B9A\u4E0A\u573A\u540D\u5355/\u5FC5\u80DC/\u6559\u5B66\u4E09\u6863\uFF09");
        } else {
          if (!Array.isArray(ts["forcedRoster"]) || ts["forcedRoster"].length === 0) {
            err(`${at}.tutorialSetup.forcedRoster`, "forcedRoster \u5FC5\u987B\u662F\u975E\u7A7A\u7684\u89D2\u8272 id \u6570\u7EC4");
          } else if (ts["forcedRoster"].length !== (isObj(globals) && isNum(globals["teamSize"]) ? globals["teamSize"] : 3)) {
            warn(`${at}.tutorialSetup.forcedRoster`, `forcedRoster \u957F\u5EA6(${ts["forcedRoster"].length}) \u4E0E globals.teamSize \u4E0D\u4E00\u81F4`);
          }
          if (ts["guaranteedWin"] !== true) err(`${at}.tutorialSetup.guaranteedWin`, "\u6559\u7A0B\u6218 guaranteedWin \u5FC5\u987B\u4E3A true");
          if (!isNum(ts["teachingTiers"]) || ts["teachingTiers"] !== 3) err(`${at}.tutorialSetup.teachingTiers`, "\u6559\u7A0B\u6218 teachingTiers \u5FC5\u987B\u4E3A 3");
        }
      }
      const steps = tide["tutorialSteps"];
      if (Array.isArray(steps)) {
        steps.forEach((s, j) => {
          if (!isObj(s)) {
            err(`${at}.tutorialSteps[${j}]`, "\u6B65\u9AA4\u4E0D\u662F\u5BF9\u8C61");
            return;
          }
          if (s["stepId"] !== void 0) {
            if (!isStr(s["stepId"]) || !s["stepId"].trim()) {
              err(`${at}.tutorialSteps[${j}].stepId`, "stepId \u51FA\u73B0\u4E86\u4F46\u4E0D\u662F\u975E\u7A7A\u5B57\u7B26\u4E32");
              return;
            }
            const sat = `${at}.tutorialSteps[${j}]`;
            if (!isStr(s["hint"]) || !s["hint"].trim()) warn(sat, `\u6B65\u9AA4 ${s["stepId"]} \u7F3A\u63D0\u793A\u6587\u6848`);
            if (s["phase"] !== void 0 && !["FORM", "BATTLE", "RESULT"].includes(s["phase"])) {
              err(sat, `phase\u300C${String(s["phase"])}\u300D\u4E0D\u662F FORM/BATTLE/RESULT`);
            }
            if (s["expectedAction"] !== void 0 && (!isStr(s["expectedAction"]) || !s["expectedAction"].trim())) {
              err(sat, "expectedAction \u51FA\u73B0\u4E86\u4F46\u4E0D\u662F\u975E\u7A7A\u5B57\u7B26\u4E32\uFF08\u6B65\u9AA4\u673A\u7684\u5B8C\u6210\u5224\u5B9A\uFF09");
            }
            if (s["phase"] === "FORM" && isStr(s["expectedAction"]) && /^(SELECT_FORM|SOOTHE|SYNERGY|ROUND_DONE):/.test(s["expectedAction"])) {
              err(sat, `\u6B65\u9AA4 ${s["stepId"]} phase=FORM \u4F46 expectedAction \u662F\u6218\u6597\u671F\u52A8\u4F5C`);
            }
            if (!isStr(s["correctiveHint"]) || !s["correctiveHint"].trim()) {
              warn(sat, `\u6B65\u9AA4 ${s["stepId"]} \u7F3A correctiveHint\uFF08\u7EA0\u9519\u63D0\u793A\uFF1B\u7F3A\u5931\u65F6\u6B65\u9AA4\u673A\u53EA\u80FD\u6CDB\u6CDB\u63D0\u793A\uFF09`);
            }
          }
        });
      }
      const rewards = tide["rewards"];
      if (!isObj(rewards)) {
        err(`${at}.rewards`, "rewards \u4E0D\u662F\u5BF9\u8C61\uFF08\u5E94\u4E3A\u4E94\u7ED3\u5C40\u5757\uFF09");
      } else {
        for (const block of TIDE_REWARD_BLOCKS) {
          const b = rewards[block];
          const bat = `${at}.rewards.${block}`;
          if (!isObj(b)) {
            err(bat, `\u7ED3\u7B97\u5757 ${block} \u7F3A\u5931\u6216\u4E0D\u662F\u5BF9\u8C61`);
            continue;
          }
          const psc = b["perSentinelChanges"];
          if (!isObj(psc)) {
            err(`${bat}.perSentinelChanges`, "perSentinelChanges \u4E0D\u662F\u5BF9\u8C61\uFF08\u5E94\u4E3A\u300C\u89D2\u8272 id \u2192 changes\u300D\uFF09");
          } else {
            for (const [cid, changes] of Object.entries(psc)) {
              if (!cid.trim()) warn(`${bat}.perSentinelChanges`, "\u51FA\u73B0\u4E86\u7A7A\u7684\u89D2\u8272 id \u952E");
              if (charIds && !charIds.has(cid)) warn(`${bat}.perSentinelChanges.${cid}`, `\u89D2\u8272\u300C${cid}\u300D\u4E0D\u5B58\u5728\u2014\u2014\u8FD9\u7EC4 changes \u662F\u5B64\u513F`);
              if (hasPollutionChange(changes)) {
                err(`${bat}.perSentinelChanges.${cid}`, "\u6536\u76CA\u5757\u4E0D\u5F97\u542B pollution \u53D8\u5316\u2014\u2014\u4FB5\u8680\u8D70\u6218\u6597\u7ED3\u675F\u503C\u5199\u56DE\uFF0C\u6536\u76CA\u5757\u518D\xB1\u5C31\u662F\u4E8C\u6B21\u6539\u5199");
              }
            }
          }
          if (hasPollutionChange(b["playerChanges"])) {
            err(`${bat}.playerChanges`, "playerChanges \u4E0D\u5F97\u542B pollution \u53D8\u5316");
          }
          if (b["setFlags"] !== void 0 && !isObj(b["setFlags"])) err(`${bat}.setFlags`, "setFlags \u4E0D\u662F\u5BF9\u8C61");
          if (b["nextEventId"] !== void 0 && b["nextEventId"] !== null && !isStr(b["nextEventId"])) err(`${bat}.nextEventId`, "nextEventId \u5FC5\u987B\u662F\u5B57\u7B26\u4E32\u6216 null");
          if (!isNum(b["timeCost"])) err(`${bat}.timeCost`, "timeCost \u4E0D\u662F\u6570\u5B57");
        }
      }
    });
  }
  const sentinelMeta = raw["sentinelMeta"];
  if (!isObj(sentinelMeta)) {
    err("tides.sentinelMeta", "sentinelMeta \u4E0D\u662F\u5BF9\u8C61\uFF08\u5E94\u4E3A\u300C\u89D2\u8272 id \u2192 \u7AD9\u4F4D\u5143\u6570\u636E\u300D\uFF09");
  } else {
    for (const [cid, meta] of Object.entries(sentinelMeta)) {
      const mat = `tides.sentinelMeta.${cid}`;
      if (charIds && !charIds.has(cid)) warn(mat, `\u89D2\u8272\u300C${cid}\u300D\u4E0D\u5B58\u5728\u2014\u2014\u8FD9\u6761\u7F16\u961F\u5143\u6570\u636E\u662F\u5B64\u513F`);
      if (!isObj(meta)) {
        err(mat, "\u5143\u6570\u636E\u4E0D\u662F\u5BF9\u8C61");
        continue;
      }
      if (!isStr(meta["position"]) || !TIDE_POSITIONS.has(meta["position"])) err(mat, `position\u300C${String(meta["position"])}\u300D\u4E0D\u662F FRONT/MID/REAR`);
      if (!Array.isArray(meta["tags"])) err(mat, "tags \u4E0D\u662F\u6570\u7EC4");
      if (!isBool(meta["availableAtStart"])) err(mat, "availableAtStart \u4E0D\u662F\u5E03\u5C14\u503C");
    }
  }
  const labels = raw["labels"];
  if (labels !== void 0 && !isObj(labels)) {
    err("tides.labels", "labels \u4E0D\u662F\u5BF9\u8C61\uFF08\u5E94\u4E3A\u300C\u952E \u2192 \u663E\u793A\u540D\u300D\uFF09");
  } else if (isObj(labels)) {
    for (const [k, v] of Object.entries(labels)) {
      if (!isStr(v) || !v.trim()) err(`tides.labels.${k}`, "\u663E\u793A\u540D\u7F3A\u5931\u6216\u4E0D\u662F\u975E\u7A7A\u5B57\u7B26\u4E32");
    }
  }
  return issues;
}
function sanitizeTides(raw) {
  if (!isObj(raw)) {
    return {
      version: 1,
      globals: {},
      bondTiers: [],
      defyBehaviors: {},
      sootheRules: {},
      pollutionRising: {},
      tides: [],
      sentinelMeta: {},
      labels: {}
    };
  }
  const bondTiers = (Array.isArray(raw["bondTiers"]) ? raw["bondTiers"] : []).filter((t) => isObj(t) && isNum(t["minCraving"]) && isStr(t["label"]) && isNum(t["strengthScale"])).map((t) => {
    if (!Object.prototype.hasOwnProperty.call(t, "obeyBonus")) return t;
    const next = { ...t };
    delete next.obeyBonus;
    return next;
  });
  const tidesRaw = Array.isArray(raw["tides"]) ? raw["tides"] : [];
  const tides = tidesRaw.filter((t) => isObj(t) && isStr(t["id"]) && !!t["id"].trim()).map((t) => {
    const next = { ...t };
    for (const key of ["strength", "eligibility", "rewards", "tutorialSetup"]) {
      if (next[key] !== void 0 && !isObj(next[key])) delete next[key];
    }
    if (next["waves"] !== void 0 && !Array.isArray(next["waves"])) next["waves"] = [];
    if (next["eligibilityOverrides"] !== void 0 && !isObj(next["eligibilityOverrides"])) next["eligibilityOverrides"] = {};
    if (next["tutorialOverrides"] !== void 0 && !isObj(next["tutorialOverrides"])) next["tutorialOverrides"] = {};
    return next;
  });
  return { ...raw, bondTiers, tides };
}
function validateUnlocks(raw) {
  if (!isObj(raw)) return [{ level: "error", at: "unlocks", text: "\u6574\u4F53\u4E0D\u662F\u5BF9\u8C61" }];
  const issues = [];
  for (const section of ["characters", "locations"]) {
    const map = raw[section];
    if (map === void 0) continue;
    if (!isObj(map)) {
      issues.push({ level: "error", at: `unlocks.${section}`, text: "\u4E0D\u662F\u5BF9\u8C61" });
      continue;
    }
    for (const [id, rule] of Object.entries(map)) {
      const at = `unlocks.${section}.${id}`;
      if (!isObj(rule)) {
        issues.push({ level: "error", at, text: "\u89C4\u5219\u4E0D\u662F\u5BF9\u8C61" });
        continue;
      }
      if (!isObj(rule.conditions)) issues.push({ level: "error", at, text: "\u7F3A\u5C11 conditions" });
      else validateConditions(rule.conditions, `${at}.conditions`, issues);
      if (!isStr(rule.hint)) issues.push({ level: "warn", at, text: "\u7F3A\u5C11 hint \u63D0\u793A\u6587\u6848" });
    }
  }
  return issues;
}
var PLAYER_LABEL_KEYS = /* @__PURE__ */ new Set(["stamina", "sanity", "empathy", "shielding", "merit", "cleanliness", "day"]);
var CHAR_LABEL_KEYS = /* @__PURE__ */ new Set(["craving", "paranoia", "pollution", "brutality", "shielding"]);
function validateLabels(raw) {
  if (!isObj(raw)) return [{ level: "error", at: "labels", text: "\u6574\u4F53\u4E0D\u662F\u5BF9\u8C61" }];
  const issues = [];
  for (const [section, whitelist] of [["player", PLAYER_LABEL_KEYS], ["characters", CHAR_LABEL_KEYS]]) {
    const map = raw[section];
    if (!isObj(map)) {
      issues.push({ level: "error", at: `labels.${section}`, text: "\u4E0D\u662F\u5BF9\u8C61\uFF08\u5E94\u4E3A\u300C\u5B57\u6BB5\u540D \u2192 \u663E\u793A\u540D\u300D\uFF09" });
      continue;
    }
    for (const [k, v] of Object.entries(map)) {
      const at = `labels.${section}.${k}`;
      if (!isStr(v) || !v.trim()) {
        issues.push({ level: "error", at, text: "\u663E\u793A\u540D\u7F3A\u5931\u6216\u4E0D\u662F\u975E\u7A7A\u5B57\u7B26\u4E32\u2014\u2014\u8BE5\u6761\u76EE\u88AB\u5254\u9664\uFF08\u6CA1\u586B\u663E\u793A\u540D\u5C31\u5220\u6389\u8FD9\u4E2A\u952E\uFF0C\u56DE\u9000\u4E3A\u663E\u793A\u5B57\u6BB5\u540D\uFF09" });
        continue;
      }
      if (!whitelist.has(k)) {
        issues.push({ level: "warn", at, text: `\u300C${k}\u300D\u4E0D\u662F\u5DF2\u77E5\u7684\u6570\u503C\u5B57\u6BB5\u2014\u2014\u8FD9\u4E2A\u663E\u793A\u540D\u6CA1\u6709\u4EFB\u4F55\u8BFB\u8005\uFF0C\u6539\u4E86\u6E38\u620F\u91CC\u4E5F\u4E0D\u4F1A\u53D8\uFF08\u591A\u534A\u662F\u5199\u9519\u4E86\u5B57\u6BB5\u540D\uFF09` });
      }
    }
  }
  return issues;
}
function sanitizeLabels(raw) {
  if (!isObj(raw)) return { version: 1, player: {}, characters: {} };
  const clean = (m) => {
    if (!isObj(m)) return {};
    const out = {};
    for (const [k, v] of Object.entries(m)) {
      if (isStr(v) && v.trim()) out[k] = v;
    }
    return out;
  };
  return { ...raw, player: clean(raw["player"]), characters: clean(raw["characters"]) };
}
function validateChats(raw, refs) {
  if (!isObj(raw)) return [{ level: "error", at: "chats", text: "\u6574\u4F53\u4E0D\u662F\u5BF9\u8C61" }];
  const trees = raw.chats;
  if (!isObj(trees)) {
    return [{ level: "error", at: "chats.chats", text: "\u4E0D\u662F\u5BF9\u8C61\uFF08\u5E94\u4E3A\u300C\u89D2\u8272id \u2192 \u5BF9\u8BDD\u6811\u300D\uFF09" }];
  }
  const charIds = refs?.characterIds ? new Set(refs.characterIds) : null;
  const issues = [];
  for (const [cid, tree] of Object.entries(trees)) {
    const at = `chats.${cid}`;
    if (charIds && !charIds.has(cid)) {
      issues.push({ level: "warn", at, text: `\u89D2\u8272\u300C${cid}\u300D\u5728 characters.json \u91CC\u4E0D\u5B58\u5728\u2014\u2014\u8FD9\u68F5\u6811\u662F\u5B64\u513F\uFF0C\u6E38\u620F\u4F1A\u5FFD\u7565\u5B83\uFF08\u89D2\u8272\u88AB\u5220\u65F6\u7F16\u8F91\u5668\u4F1A\u7EA7\u8054\u6E05\u7406\uFF0C\u770B\u5230\u8FD9\u6761\u8BF4\u660E\u662F\u624B\u6539\u7684 JSON\uFF09` });
    }
    if (!isObj(tree)) {
      issues.push({ level: "error", at, text: "\u5BF9\u8BDD\u6811\u4E0D\u662F\u5BF9\u8C61\u2014\u2014\u6574\u68F5\u5254\u9664" });
      continue;
    }
    const stateNames = Object.keys(tree);
    if (stateNames.length === 0) {
      issues.push({ level: "warn", at, text: "\u5BF9\u8BDD\u6811\u662F\u7A7A\u7684\uFF08\u6CA1\u6709\u4EFB\u4F55\u72B6\u6001\uFF09\u2014\u2014\u6E38\u620F\u91CC\u7B49\u540C\u6CA1\u6709\u6811" });
      continue;
    }
    if (!("initial" in tree)) {
      issues.push({ level: "warn", at, text: "\u7F3A\u5C11 initial \u72B6\u6001\u2014\u2014\u804A\u5929\u5165\u53E3\u56FA\u5B9A\u4ECE initial \u5F00\u59CB\uFF0C\u7F3A\u4E86\u5B83\u73A9\u5BB6\u70B9\u8FDB\u6765\u4F1A\u663E\u793A\u300C\u6682\u65E0\u5BF9\u8BDD\u300D\u3002\u628A\u5165\u53E3\u8282\u70B9\u547D\u540D\u4E3A initial \u5373\u53EF" });
    }
    for (const [state, node] of Object.entries(tree)) {
      const nat = `${at}.${state}`;
      if (!isObj(node)) {
        issues.push({ level: "error", at: nat, text: "\u8282\u70B9\u4E0D\u662F\u5BF9\u8C61\u2014\u2014\u88AB\u5254\u9664" });
        continue;
      }
      if (node.prompt !== void 0 && !isStr(node.prompt)) {
        issues.push({ level: "error", at: nat, text: "prompt \u4E0D\u662F\u5B57\u7B26\u4E32" });
      }
      if (!Array.isArray(node.options)) {
        issues.push({ level: "error", at: nat, text: "options \u4E0D\u662F\u6570\u7EC4\u2014\u2014\u8282\u70B9\u88AB\u5254\u9664" });
        continue;
      }
      node.options.forEach((o, j) => {
        const oat = `${nat} \u9009\u9879${j + 1}`;
        if (!isObj(o)) {
          issues.push({ level: "error", at: oat, text: "\u9009\u9879\u4E0D\u662F\u5BF9\u8C61\u2014\u2014\u88AB\u5254\u9664" });
          return;
        }
        if (!isStr(o.text) || !o.text.trim()) issues.push({ level: "error", at: oat, text: "\u73A9\u5BB6\u6D88\u606F text \u7F3A\u5931\u6216\u4E3A\u7A7A\u2014\u2014\u88AB\u5254\u9664" });
        if (!isStr(o.reply) || !o.reply.trim()) issues.push({ level: "error", at: oat, text: "\u89D2\u8272\u56DE\u590D reply \u7F3A\u5931\u6216\u4E3A\u7A7A\u2014\u2014\u88AB\u5254\u9664" });
        if (!isStr(o.nextState) || !o.nextState.trim()) {
          issues.push({ level: "error", at: oat, text: "nextState \u7F3A\u5931\u6216\u4E3A\u7A7A\u2014\u2014\u88AB\u5254\u9664" });
        } else if (!stateNames.includes(o.nextState)) {
          issues.push({ level: "error", at: oat, text: `nextState\u300C${o.nextState}\u300D\u5728\u8FD9\u68F5\u6811\u91CC\u4E0D\u5B58\u5728\u2014\u2014\u73A9\u5BB6\u9009\u5B8C\u4F1A\u65AD\u7EBF\uFF08\u663E\u793A\u300C\u8FDE\u63A5\u5DF2\u4E2D\u65AD\u300D\uFF09\uFF0C\u5FC5\u987B\u5148\u4FEE\u597D\u518D\u4FDD\u5B58` });
        }
        if (o.changes !== void 0) {
          if (!Array.isArray(o.changes)) {
            issues.push({ level: "error", at: oat, text: "changes \u4E0D\u662F\u6570\u7EC4" });
          } else {
            o.changes.forEach((ef, k) => {
              if (!isObj(ef) || !isStr(ef.target) || !isStr(ef.stat) || !isNum(ef.value)) {
                issues.push({ level: "error", at: `${oat} \u6548\u679C${k + 1}`, text: "change \u9700\u8981 {target, stat, value:number}" });
              }
            });
          }
        }
      });
    }
  }
  return issues;
}
function sanitizeChats(raw) {
  if (!isObj(raw) || !isObj(raw.chats)) return { version: 1, chats: {} };
  const outTrees = {};
  for (const [cid, tree] of Object.entries(raw.chats)) {
    if (!isObj(tree)) continue;
    const outNodes = {};
    for (const [state, node] of Object.entries(tree)) {
      if (!isObj(node) || !Array.isArray(node.options)) continue;
      const options = node.options.filter((o) => isObj(o) && isStr(o.text) && !!o.text.trim() && isStr(o.reply) && !!o.reply.trim() && isStr(o.nextState) && !!o.nextState.trim());
      outNodes[state] = { ...node, options };
    }
    outTrees[cid] = outNodes;
  }
  return { ...raw, chats: outTrees };
}
function validateConditions(raw, at, issues) {
  if (!isObj(raw)) {
    issues.push({ level: "error", at, text: "\u6761\u4EF6\u5757\u4E0D\u662F\u5BF9\u8C61" });
    return;
  }
  const warn = (text) => issues.push({ level: "warn", at, text });
  if (raw.stats !== void 0) {
    if (!Array.isArray(raw.stats)) warn("stats \u4E0D\u662F\u6570\u7EC4");
    else raw.stats.forEach((s, i) => {
      const sat = `${at}.stats[${i}]`;
      if (!isObj(s) || !isStr(s.stat) || !isStr(s.comparison) || !isNum(s.value)) {
        issues.push({ level: "error", at: sat, text: "\u9700\u8981 {stat, comparison, value:number}" });
      } else if (!COMPARISONS.has(s.comparison)) {
        issues.push({ level: "error", at: sat, text: `comparison\u300C${s.comparison}\u300D\u53EA\u80FD\u662F gte/lte/gt/lt/eq` });
      }
    });
  }
  if (raw.flags !== void 0 && !isObj(raw.flags)) warn("flags \u4E0D\u662F\u5BF9\u8C61");
  if (raw.minDay !== void 0 && !isNum(raw.minDay)) warn("minDay \u4E0D\u662F\u6570\u5B57");
  if (raw.eventsCompleted !== void 0 && !Array.isArray(raw.eventsCompleted)) warn("eventsCompleted \u4E0D\u662F\u6570\u7EC4");
  if (raw.locationId !== void 0 && !isStr(raw.locationId)) warn("locationId \u4E0D\u662F\u5B57\u7B26\u4E32");
}
var combatEncounterIds = (raw) => {
  if (!isObj(raw) || !Array.isArray(raw["encounters"])) return [];
  return raw["encounters"].filter((e) => isObj(e)).map((e) => isStr(e["id"]) ? e["id"] : "").filter((id) => id !== "");
};
var characterIdsOf = (raw) => {
  if (!Array.isArray(raw)) return [];
  return raw.filter((c) => isObj(c)).map((c) => isStr(c["id"]) ? c["id"] : "").filter((id) => id !== "");
};
function validateContentDoc(doc, calendarRefs) {
  const combatRefs = { encounterIds: combatEncounterIds(doc.combats) };
  return [
    ...validateEvents(doc.events, combatRefs),
    ...validateCharacters(doc.characters),
    ...validateLocations(doc.locations, combatRefs),
    ...validateUnlocks(doc.unlocks),
    ...validateCalendar(doc.calendar, calendarRefs),
    ...validateCombats(doc.combats),
    ...validateLabels(doc.labels),
    ...validateChats(doc.chats, { characterIds: characterIdsOf(doc.characters) }),
    ...validateTides(doc.tides, { characterIds: characterIdsOf(doc.characters) })
  ];
}
var countErrors = (issues) => issues.filter((i) => i.level === "error").length;
function reportIssues(file, issues) {
  if (issues.length === 0) return;
  const errors = countErrors(issues);
  const head = `[\u5185\u5BB9\u6570\u636E] ${file} \u6709 ${errors} \u4E2A\u9519\u8BEF\u3001${issues.length - errors} \u4E2A\u8B66\u544A`;
  if (errors > 0) console.error(head);
  else console.warn(head);
  for (const i of issues.slice(0, 20)) {
    const line = `  [${i.level}] ${i.at}: ${i.text}`;
    if (i.level === "error") console.error(line);
    else console.warn(line);
  }
  if (issues.length > 20) console.warn(`  ... \u53E6\u6709 ${issues.length - 20} \u6761`);
}
function loadCharacters(raw) {
  reportIssues("characters.json", validateCharacters(raw));
  return sanitizeCharacters(raw);
}
function loadLocations(raw) {
  reportIssues("locations.json", validateLocations(raw));
  return sanitizeLocations(raw);
}
function loadCalendar(raw) {
  reportIssues("calendar.json", validateCalendar(raw));
  return sanitizeCalendar(raw);
}
function loadCombats(raw) {
  reportIssues("combats.json", validateCombats(raw));
  return sanitizeCombats(raw);
}
function loadLabels(raw) {
  reportIssues("labels.json", validateLabels(raw));
  return sanitizeLabels(raw);
}
function loadChats(raw) {
  reportIssues("chats.json", validateChats(raw));
  return sanitizeChats(raw);
}
function loadTides(raw) {
  reportIssues("tides.json", validateTides(raw));
  return sanitizeTides(raw);
}

// content/data/characters.json
var characters_default = [
  {
    id: "ALEX",
    name: "\u4E9A\u5386\u514B\u65AF",
    class: "\u54E8\u5175",
    rank: "S",
    affiliation: "\u767D\u5854",
    themeColor: "bg-red-500",
    description: "\u66B4\u8E81\u7684S\u7EA7\u54E8\u5175",
    tags: [
      "\u5F3A\u653B",
      "\u6613\u6012"
    ],
    profile: {
      age: "27",
      height: "192cm",
      likes: "\u9AD8\u5F3A\u5EA6\u8BAD\u7EC3\u3001\u5B89\u9759\u7684\u5C4B\u9876",
      dislikes: "\u88AB\u601C\u60AF\u3001\u72ED\u7A84\u5C01\u95ED\u7684\u7A7A\u95F4",
      quote: "\u522B\u7528\u90A3\u79CD\u773C\u795E\u770B\u6211\u3002",
      background: "\u767D\u5854\u73B0\u5F79\u6700\u5F3A\u7684S\u7EA7\u54E8\u5175\u4E4B\u4E00\u3002\u7CBE\u795E\u6C61\u67D3\u957F\u671F\u5904\u4E8E\u9AD8\u4F4D\uFF0C\u9760\u6291\u5236\u5242\u548C\u9AD8\u5F3A\u5EA6\u8BAD\u7EC3\u7EF4\u6301\u6E05\u9192\u3002",
      secret: "\uFF08\u672A\u89E3\u9501\uFF09"
    },
    shielding: 50,
    pollution: 65,
    quantumBeast: {
      name: "Fenrir",
      type: "\u72FC",
      status: "\u6D3B\u8DC3",
      description: "\u5DE8\u5927\u7684\u7070\u72FC"
    },
    paranoia: 30,
    brutality: 60,
    craving: 40,
    bindingStatus: "\u672A\u7ED3\u5408",
    clearanceLevel: 5,
    condition: "NORMAL",
    inhibitorEffect: "NONE",
    currentLocationId: "TRAINING_GROUND"
  },
  {
    id: "SAMUEL",
    name: "\u5361\u65AF\u5E15\u30FB\u6E29\u7279\u6C83\u65AF",
    class: "\u54E8\u5175",
    rank: "S",
    affiliation: "\u767D\u5854",
    themeColor: "bg-blue-600",
    description: "\u767D\u5854\u4F5C\u6218\u90E8\u9996\u5E2D\u54E8\u5175 / \u6E29\u7279\u6C83\u65AF\u5BB6\u65CF\u5AE1\u7CFB / \u6807\u51C6\u54E8\u5175\u8303\u672C",
    tags: [
      "\u51B7\u9759",
      "\u63A7\u5236"
    ],
    profile: {
      age: "31",
      height: "188cm",
      likes: "\u79E9\u5E8F\u3001\u53EF\u9884\u6D4B\u7684\u7ED3\u679C",
      dislikes: "\u5931\u63A7\u3001\u672A\u7ECF\u62A5\u5907\u7684\u884C\u52A8",
      quote: "\u5B8C\u7F8E\u7684\u5C4F\u969C\u662F\u62B5\u5FA1\u4E00\u5207\u6DF7\u4E71\u7684\u57FA\u7840\u3002",
      background: "\u6E29\u7279\u6C83\u65AF\u5BB6\u65CF\u662F\u767D\u5854\u5EFA\u5854\u4E4B\u521D\u7684\u529F\u52CB\u5BB6\u65CF\uFF0C\u4E16\u4EE3\u8F93\u51FA\u9AD8\u9636\u54E8\u5175\u4E0E\u5411\u5BFC\u3002\u5361\u65AF\u5E15\u4ECE\u4E09\u5C81\u8D77\u63A5\u53D7\u767D\u5854\u6807\u51C6\u542F\u8499\uFF0C\u5341\u4E8C\u5C81\u8FDB\u5165\u5C11\u5E74\u519B\u6821\uFF0C\u5341\u4E03\u5C81\u767B\u4E0A\u6218\u573A\u3002\n\n\u4ED6\u6267\u884C\u8FC7\u5341\u4E03\u6B21\u9AD8\u5371\u866B\u6F6E\u6E05\u7F34\u4EFB\u52A1\uFF0C\u4F5C\u6218\u6210\u529F\u7387 100%\uFF0C\u662F\u767D\u5854\u5BA3\u4F20\u624B\u518C\u3001\u8363\u8A89\u5899\u548C\u519B\u6821\u6559\u6750\u4E2D\u7684 \u201C\u6807\u51C6\u54E8\u5175\u201D \u8303\u672C\u3002\n\n\u4F46\u8FD9\u4EFD\u5B8C\u7F8E\u5E76\u975E\u6765\u81EA\u5929\u8D4B\u7684\u653E\u7EB5\uFF0C\u800C\u662F\u6765\u81EA\u957F\u5E74\u7684\u81EA\u6211\u5265\u524A\u3002\n\u5341\u4E94\u5C81\u7B2C\u4E00\u6B21\u5927\u89C4\u6A21\u866B\u6F6E\u540E\uFF0C\u4ED6\u7ECF\u5386\u4E86\u4E25\u91CD\u7CBE\u795E\u8FC7\u8F7D\u3002\u5BB6\u65CF\u544A\u8BC9\u4ED6\uFF1A\u201C\u54E8\u5175\u5931\u63A7\u5C31\u662F\u5E9F\u7269\u3002\u201D \u6559\u5B98\u544A\u8BC9\u4ED6\uFF1A\u201C\u60C5\u7EEA\u662F\u611F\u5B98\u7684\u654C\u4EBA\u3002\u201D\n\n\u4ECE\u90A3\u5929\u8D77\uFF0C\u4ED6\u5B66\u4F1A\u4E86\u628A\u81EA\u5DF1\u7684\u4E00\u5207\u5F02\u5E38\u90FD\u5C01\u8FDB\u51B0\u5C42\u3002",
      secret: "\uFF08\u672A\u89E3\u9501\uFF09"
    },
    shielding: 95,
    pollution: 80,
    quantumBeast: {
      name: "Glacies",
      type: "\u96EA\u8C79",
      status: "\u9759\u9ED8",
      description: "\u4F18\u96C5\u7684\u96EA\u8C79"
    },
    paranoia: 80,
    brutality: 20,
    craving: 10,
    bindingStatus: "\u672A\u7ED3\u5408",
    clearanceLevel: 9,
    condition: "NORMAL",
    inhibitorEffect: "NONE",
    currentLocationId: "CENTRAL_COMMAND"
  },
  {
    id: "JULIAN",
    name: "\u5C24\u5229\u5B89",
    class: "\u54E8\u5175",
    rank: "A",
    affiliation: "\u767D\u5854",
    themeColor: "bg-green-500",
    description: "\u6E29\u67D4\u7684\u6CBB\u7597\u5E08",
    tags: [
      "\u6CBB\u6108",
      "\u8179\u9ED1"
    ],
    profile: {
      age: "25",
      height: "180cm",
      likes: "\u7167\u6599\u690D\u7269\u3001\u89C2\u5BDF\u4ED6\u4EBA\u7684\u53CD\u5E94",
      dislikes: "\u88AB\u62D2\u7EDD\u3001\u7C97\u66B4\u7684\u5BF9\u5F85",
      quote: "\u4F60\u4ECA\u5929\u2026\u2026\u4E5F\u5F88\u7D2F\u5427\uFF1F",
      background: "\u6052\u6E29\u82B1\u56ED\u7684\u5E38\u9A7B\u6CBB\u7597\u5E08\uFF0C\u64C5\u957F\u7CBE\u795E\u758F\u5BFC\u3002\u8868\u9762\u6E29\u67D4\u4F53\u8D34\uFF0C\u5185\u5FC3\u5374\u6709\u7740\u6781\u5F3A\u7684\u5360\u6709\u6B32\u3002",
      secret: "\uFF08\u672A\u89E3\u9501\uFF09"
    },
    shielding: 60,
    pollution: 15,
    quantumBeast: {
      name: "Vine",
      type: "\u85E4\u8513\u9E7F",
      status: "\u5E73\u9759",
      description: "\u957F\u7740\u679D\u53F6\u89D2\u7684\u9E7F"
    },
    paranoia: 20,
    brutality: 10,
    craving: 0,
    bindingStatus: "\u672A\u7ED3\u5408",
    clearanceLevel: 6,
    condition: "NORMAL",
    inhibitorEffect: "NONE",
    currentLocationId: "GARDEN"
  },
  {
    id: "ZERO",
    name: "Z",
    class: "\u672A\u77E5",
    rank: "UNDEFINED",
    affiliation: "\u53CD\u53DB\u519B",
    themeColor: "bg-slate-700",
    description: "\u795E\u79D8\u7684\u6697\u7F51\u884C\u8005",
    tags: [
      "\u795E\u79D8",
      "\u5371\u9669"
    ],
    profile: {
      age: "\u4E0D\u660E",
      height: "\u4E0D\u660E",
      likes: "\u4E0D\u88AB\u53D1\u73B0\u3001\u89C2\u5BDF\u767D\u5854",
      dislikes: "\u80CC\u53DB\u3001\u5F3A\u5149",
      quote: "\u597D\u5947\u5FC3\u5728\u5E95\u5C42\u6D3B\u4E0D\u957F\u3002",
      background: "\u6E38\u8D70\u5728\u767D\u5854\u5E95\u5C42\u6697\u57DF\u7684\u6697\u7F51\u884C\u8005\uFF0C\u7CBE\u795E\u4F53\u662F\u4E00\u53EA\u878D\u5165\u9634\u5F71\u7684\u4E4C\u9E26\u3002\u56FA\u6267\u5EA6\u6781\u9AD8\u3002",
      secret: "\uFF08\u672A\u89E3\u9501\uFF09"
    },
    shielding: 80,
    pollution: 40,
    quantumBeast: {
      name: "Shadow",
      type: "\u4E4C\u9E26",
      status: "\u9690\u533F",
      description: "\u878D\u5165\u9634\u5F71\u7684\u4E4C\u9E26"
    },
    paranoia: 80,
    brutality: 50,
    craving: 5,
    bindingStatus: "\u672A\u7ED3\u5408",
    clearanceLevel: 0,
    condition: "NORMAL",
    inhibitorEffect: "NONE",
    currentLocationId: "BLACK_MARKET"
  },
  {
    id: "NEW_CHAR_1",
    name: "\u767D\u5854\u4E2D\u592E\u6307\u6325\u90E8\u9891\u6BB5",
    class: "\u54E8\u5175",
    rank: "A",
    affiliation: "\u767D\u5854",
    themeColor: "bg-slate-500",
    description: "1",
    tags: [
      "1"
    ],
    profile: {
      age: "1",
      height: "1",
      birthday: "1",
      likes: "1",
      dislikes: "1",
      quote: "1",
      background: "1",
      secret: "1"
    },
    shielding: 0,
    pollution: 0,
    quantumBeast: {
      name: "1",
      type: "1",
      status: "\u7A33\u5B9A",
      description: "1"
    },
    paranoia: 0,
    brutality: 0,
    craving: 0,
    bindingStatus: "\u672A\u7ED3\u5408",
    clearanceLevel: 10,
    condition: "NORMAL",
    inhibitorEffect: "NONE",
    currentLocationId: "TOWER_HALL"
  }
];

// content/characters.ts
var NONE_CHARACTER = {
  id: "NONE" /* NONE */,
  name: "Unknown",
  class: CharacterClass.UNKNOWN,
  rank: "UNDEFINED",
  affiliation: Affiliation.UNKNOWN,
  themeColor: "bg-gray-500",
  description: "",
  tags: [],
  shielding: 0,
  pollution: 0,
  quantumBeast: { name: "", type: "", status: "", description: "" },
  paranoia: 0,
  brutality: 0,
  craving: 0,
  bindingStatus: BindingStatus.UNBOUND,
  clearanceLevel: 0,
  condition: "",
  inhibitorEffect: "NONE",
  currentLocationId: "DORM" /* DORM */
};
var CHARACTER_ROSTER = loadCharacters(characters_default);
var INITIAL_CHARACTERS = {
  ["NONE" /* NONE */]: NONE_CHARACTER,
  ...Object.fromEntries(CHARACTER_ROSTER.map((c) => [c.id, c]))
};

// content/data/locations.json
var locations_default = [
  {
    id: "DORM",
    name: "\u79C1\u4EBA\u5BBF\u820D",
    description: "\u4F60\u7684\u79C1\u4EBA\u4F11\u606F\u7A7A\u95F4\u3002",
    narrative: "\u6E29\u6696\u7684\u706F\u5149\uFF0C\u719F\u6089\u7684\u5E8A\u94FA\u3002",
    themeColor: "border-slate-500 text-slate-500",
    zone: "WARM_HEARTH",
    openHour: 0,
    closeHour: 24,
    travelStaminaCost: 0,
    entrySanityCost: 0,
    actions: [
      {
        id: "deep_sleep",
        label: "\u6DF1\u5EA6\u7761\u7720",
        description: "\u6062\u590D\u5168\u90E8\u4F53\u529B\uFF0C\u8FDB\u5165\u7B2C\u4E8C\u5929",
        staminaCost: 0,
        timeCost: 7,
        changes: [
          {
            target: "PLAYER",
            stat: "stamina",
            value: 100
          }
        ],
        resultLog: "\u4F60\u7761\u5F97\u5F88\u6C89\u3002"
      },
      {
        id: "rest_on_sofa",
        label: "\u5C0F\u61A9",
        description: "\u6062\u590D\u5C11\u91CF\u7406\u667A",
        staminaCost: 0,
        timeCost: 2,
        changes: [
          {
            target: "PLAYER",
            stat: "sanity",
            value: 20
          }
        ],
        resultLog: "\u4F60\u5728\u6C99\u53D1\u4E0A\u772F\u4E86\u4E00\u4F1A\u513F\u3002"
      },
      {
        id: "take_shower",
        label: "\u6DCB\u6D74",
        description: "\u6E05\u6D01\u8EAB\u4F53\uFF0C\u6062\u590D\u7406\u667A",
        staminaCost: 5,
        timeCost: 1,
        changes: [
          {
            target: "PLAYER",
            stat: "sanity",
            value: 5
          }
        ],
        resultLog: "\u6E29\u70ED\u7684\u6C34\u6D41\u5E26\u8D70\u4E86\u75B2\u60EB\u3002"
      },
      {
        id: "process_files",
        label: "\u5904\u7406\u516C\u6587",
        description: "\u63D0\u5347\u540D\u671B",
        staminaCost: 10,
        timeCost: 2,
        changes: [
          {
            target: "PLAYER",
            stat: "merit",
            value: 2
          }
        ],
        resultLog: "\u4F60\u5904\u7406\u4E86\u4E00\u4E9B\u67AF\u71E5\u7684\u6587\u4EF6\u3002"
      },
      {
        id: "check_mirror",
        label: "\u6574\u7406\u4EEA\u5BB9",
        description: "\u5207\u6362\u4FE1\u606F\u7D20",
        staminaCost: 2,
        timeCost: 0.5,
        changes: [],
        resultLog: "\u4F60\u770B\u7740\u955C\u5B50\u91CC\u7684\u81EA\u5DF1\u3002"
      },
      {
        id: "view_collection",
        label: "\u67E5\u770B\u6536\u85CF",
        description: "\u68C0\u89C6\u6536\u96C6\u5230\u7684\u7269\u54C1",
        staminaCost: 0,
        timeCost: 0,
        changes: [],
        resultLog: ""
      },
      {
        id: "talk_to_samuel",
        label: "\u4E0E\u585E\u7F2A\u5C14\u4EA4\u8C08",
        description: "\u7B80\u5355\u7684\u65E5\u5E38\u5BF9\u8BDD",
        staminaCost: 5,
        timeCost: 0.5,
        changes: [
          {
            target: "SAMUEL",
            stat: "craving",
            value: 1
          }
        ],
        resultLog: "\u4F60\u4EEC\u804A\u4E86\u51E0\u53E5\u5DE5\u4F5C\u3002"
      },
      {
        id: "observe_samuel",
        label: "\u89C2\u5BDF\u585E\u7F2A\u5C14",
        description: "\u9ED8\u9ED8\u89C2\u5BDF",
        staminaCost: 0,
        timeCost: 0.5,
        changes: [],
        resultLog: "\u4ED6\u770B\u8D77\u6765\u4E00\u4E1D\u4E0D\u82DF\u3002"
      }
    ]
  },
  {
    id: "TRAINING_GROUND",
    name: "\u6A21\u62DF\u8BAD\u7EC3\u573A",
    description: "\u54E8\u5175\u91CA\u653E\u8FC7\u5269\u7CBE\u529B\u7684\u5730\u65B9\u3002",
    narrative: "\u7A7A\u6C14\u4E2D\u5F25\u6F2B\u7740\u81ED\u6C27\u548C\u6C57\u6C34\u7684\u5473\u9053\u3002\u91D1\u5C5E\u649E\u51FB\u58F0\u6B64\u8D77\u5F7C\u4F0F\u3002",
    themeColor: "border-red-500 text-red-500",
    zone: "IRON_CAGE",
    openHour: 6,
    closeHour: 22,
    travelStaminaCost: 10,
    entrySanityCost: 5,
    actions: [
      {
        id: "watch_training",
        label: "\u89C2\u770B\u8BAD\u7EC3",
        description: "\u89C2\u5BDF\u54E8\u5175\u4EEC\u7684\u6218\u6597\u6280\u5DE7\u3002",
        staminaCost: 5,
        timeCost: 1,
        changes: [
          {
            target: "PLAYER",
            stat: "merit",
            value: 2
          }
        ],
        resultLog: "\u4F60\u8BB0\u5F55\u4E0B\u4E86\u54E8\u5175\u4EEC\u7684\u6218\u6597\u6570\u636E\u3002"
      },
      {
        id: "calm_alex",
        label: "\u66FF\u4ED6\u538B\u4E00\u538B\u4FB5\u8680",
        description: "\u628A\u7CBE\u795E\u89E6\u68A2\u63A2\u8FDB\u53BB\uFF0C\u66FF\u4ED6\u628A\u7FFB\u6D8C\u7684\u4FB5\u8680\u538B\u4E0B\u53BB\u4E00\u70B9\u3002",
        staminaCost: 10,
        timeCost: 1,
        changes: [
          {
            target: "ALEX",
            stat: "pollution",
            value: -10
          },
          {
            target: "PLAYER",
            stat: "stamina",
            value: -10
          }
        ],
        resultLog: "\u4F60\u628A\u7CBE\u795E\u89E6\u68A2\u63A2\u8FDB\u53BB\uFF0C\u66FF\u4ED6\u628A\u7FFB\u6D8C\u7684\u4E1C\u897F\u4E00\u5BF8\u4E00\u5BF8\u538B\u56DE\u53BB\u3002\u4ED6\u7684\u547C\u5438\u6162\u4E86\u4E0B\u6765\u3002\uFF08\u4FB5\u8680 -10 / \u4F53\u529B -10\uFF09"
      },
      {
        id: "training_ground_enter_combat",
        label: "\u8BAD\u7EC3",
        description: "\u8FDB\u5165\u4ED6\u7684\u7CBE\u795E\u57DF\uFF0C\u5C55\u5F00\u4E00\u573A\u758F\u5BFC\u6218\u3002",
        staminaCost: 0,
        timeCost: 0,
        changes: [],
        resultLog: "",
        startCombatId: "combat_alex_new"
      }
    ]
  },
  {
    id: "GARDEN",
    name: "\u6052\u6E29\u82B1\u56ED",
    description: "\u5145\u6EE1\u4E86\u73CD\u7A00\u690D\u7269\u7684\u4EBA\u9020\u6E29\u5BA4\u3002",
    narrative: "\u6E7F\u6DA6\u7684\u6CE5\u571F\u6C14\u606F\u548C\u82B1\u9999\u4EA4\u7EC7\u3002\u8FD9\u91CC\u662F\u767D\u5854\u4E2D\u96BE\u5F97\u7684\u5B81\u9759\u4E4B\u5730\u3002",
    themeColor: "border-green-500 text-green-500",
    zone: "WARM_HEARTH",
    openHour: 8,
    closeHour: 20,
    travelStaminaCost: 5,
    entrySanityCost: 0,
    actions: [
      {
        id: "meditate",
        label: "\u51A5\u60F3",
        description: "\u5728\u5B89\u9759\u7684\u73AF\u5883\u4E2D\u6062\u590D\u7406\u667A\u3002",
        staminaCost: 0,
        timeCost: 2,
        changes: [
          {
            target: "PLAYER",
            stat: "sanity",
            value: 15
          }
        ],
        resultLog: "\u4F60\u611F\u53D7\u7740\u690D\u7269\u7684\u547C\u5438\uFF0C\u5185\u5FC3\u5E73\u9759\u4E86\u4E0B\u6765\u3002"
      },
      {
        id: "chat_julian",
        label: "\u5BFB\u627E\u5C24\u5229\u5B89",
        description: "\u4ED6\u53EF\u80FD\u5728\u8FD9\u91CC\u7167\u6599\u690D\u7269\u3002",
        staminaCost: 5,
        timeCost: 1,
        changes: [],
        resultLog: "\uFF08\u89E6\u53D1\u5267\u60C5\uFF09"
      }
    ]
  },
  {
    id: "CENTRAL_COMMAND",
    name: "\u4E2D\u592E\u6307\u6325\u90E8",
    description: "\u767D\u5854\u7684\u5927\u8111\uFF0C\u5904\u7406\u4E00\u5207\u6307\u4EE4\u3002",
    narrative: "\u5DE8\u5927\u7684\u5168\u606F\u5C4F\u5E55\u95EA\u70C1\u7740\u6570\u636E\u6D41\u3002\u8FD9\u91CC\u53EA\u6709\u51B0\u51B7\u7684\u7406\u6027\u548C\u7EDD\u5BF9\u7684\u79E9\u5E8F\u3002",
    themeColor: "border-blue-500 text-blue-500",
    zone: "WHITE_CORE",
    openHour: 8,
    closeHour: 18,
    travelStaminaCost: 5,
    entrySanityCost: 5,
    actions: [
      {
        id: "report_duty",
        label: "\u6C47\u62A5\u5DE5\u4F5C",
        description: "\u5411\u4E0A\u7EA7\u6C47\u62A5\u4ECA\u65E5\u8FDB\u5EA6\u3002",
        staminaCost: 10,
        timeCost: 1,
        changes: [
          {
            target: "PLAYER",
            stat: "merit",
            value: 3
          }
        ],
        resultLog: "\u4E0A\u7EA7\u5BF9\u4F60\u7684\u62A5\u544A\u8868\u793A\u6EE1\u610F\u3002"
      },
      {
        id: "seek_resonance",
        label: "\u611F\u77E5\u5171\u9E23",
        description: "\u5728\u7E41\u5FD9\u7684\u6570\u636E\u6D41\u4E2D\u5BFB\u627E\u7279\u5B9A\u7684\u7CBE\u795E\u6CE2\u957F\u3002",
        staminaCost: 15,
        timeCost: 1,
        changes: [],
        resultLog: "\uFF08\u89E6\u53D1\u5267\u60C5\uFF09"
      },
      {
        id: "invite_samuel_dorm",
        label: "\u9080\u8BF7\u5361\u65AF\u5E15",
        description: "\u5C1D\u8BD5\u9080\u8BF7\u4ED6\u53BB\u4F60\u7684\u5BBF\u820D\u5750\u5750",
        staminaCost: 20,
        timeCost: 1,
        changes: [],
        resultLog: "\u51FA\u4E4E\u610F\u6599\u5730\uFF0C\u4ED6\u540C\u610F\u4E86\u4F60\u7684\u9080\u8BF7\u3002"
      }
    ]
  },
  {
    id: "BLACK_MARKET",
    name: "\u5E95\u5C42\u6697\u57DF",
    description: "\u88AB\u767D\u5854\u9057\u5FD8\u7684\u6CD5\u5916\u4E4B\u5730\u3002",
    narrative: "\u9713\u8679\u706F\u95EA\u70C1\uFF0C\u9634\u5F71\u4E2D\u6F5C\u4F0F\u7740\u5371\u9669\u3002",
    themeColor: "border-purple-500 text-purple-500",
    zone: "GRAY_ZONE",
    openHour: 20,
    closeHour: 4,
    travelStaminaCost: 15,
    entrySanityCost: 10,
    actions: [
      {
        id: "buy_intel",
        label: "\u8D2D\u4E70\u60C5\u62A5",
        description: "\u82B1\u8D39\u540D\u671B\u83B7\u53D6\u9690\u79D8\u4FE1\u606F\u3002",
        staminaCost: 5,
        timeCost: 1,
        changes: [
          {
            target: "PLAYER",
            stat: "merit",
            value: -5
          }
        ],
        resultLog: "\u4F60\u83B7\u5F97\u4E86\u4E00\u4E9B\u5173\u4E8E\u201C\u5E7D\u7075\u201D\u7684\u4F20\u95FB\u3002"
      },
      {
        id: "secret_rendezvous",
        label: "\u79D8\u5BC6\u63A5\u5934",
        description: "\u5BFB\u627E\u90A3\u4E2A\u795E\u79D8\u7684\u4EE3\u53F7\u3002",
        staminaCost: 20,
        timeCost: 2,
        changes: [],
        resultLog: "\uFF08\u89E6\u53D1\u5267\u60C5\uFF09"
      }
    ]
  },
  {
    id: "SEWER_OUTLET",
    name: "\u5E9F\u5F03\u6C34\u9053",
    description: "\u57CE\u5E02\u7684\u6392\u6CC4\u53E3",
    narrative: "\u6076\u81ED\u3001\u6F6E\u6E7F\u3001\u9ED1\u6697\u3002\u8FD9\u91CC\u662F\u6574\u4E2A\u57FA\u5730\u7684\u6C61\u79FD\u805A\u96C6\u5730\uFF0C\u4E5F\u662F\u9003\u79BB\u767D\u5854\u76D1\u63A7\u7684\u552F\u4E00\u901A\u9053\u2014\u2014\u5982\u679C\u4F60\u4E0D\u4ECB\u610F\u4E0E\u53D8\u5F02\u7684\u8001\u9F20\u4E3A\u4F34\u7684\u8BDD\u3002",
    themeColor: "border-lime-900 text-lime-900",
    zone: "GRAY_ZONE",
    openHour: 0,
    closeHour: 24,
    travelStaminaCost: 8,
    entrySanityCost: 5,
    actions: [
      {
        id: "hide_item",
        label: "\u85CF\u533F\u7269\u54C1",
        description: "\u5C06\u8FDD\u7981\u54C1\u85CF\u5728\u9690\u853D\u7684\u7BA1\u9053\u7F1D\u9699\u4E2D\u3002",
        staminaCost: 10,
        timeCost: 1,
        changes: [
          {
            target: "PLAYER",
            stat: "sanity",
            value: 5
          }
        ],
        resultLog: "\u4F60\u5C06\u4E1C\u897F\u85CF\u597D\uFF0C\u786E\u4FE1\u6CA1\u6709\u4EBA\u80FD\u627E\u5230\u3002\u8FD9\u8BA9\u4F60\u7D27\u7EF7\u7684\u795E\u7ECF\u7A0D\u5FAE\u653E\u677E\u4E86\u4E00\u4E9B\u3002"
      },
      {
        id: "meet_dealer",
        label: "\u3010\u4EA4\u6613\u3011\u4E0E\u5356\u5BB6\u63A5\u5934",
        description: "\u6309\u7167\u6697\u7F51\u7684\u7EA6\u5B9A\uFF0C\u524D\u5F80\u6307\u5B9A\u5750\u6807\u63D0\u53D6\u8D27\u7269\u3002",
        staminaCost: 15,
        timeCost: 1,
        changes: [],
        resultLog: "\u4F60\u5728\u9634\u6697\u7684\u89D2\u843D\u91CC\u89C1\u5230\u4E86\u90A3\u4E2A\u6234\u7740\u9762\u5177\u7684\u4E2D\u95F4\u4EBA\u3002\u4E00\u624B\u4EA4\u94B1\uFF0C\u4E00\u624B\u4EA4\u8D27\u3002",
        condition: {
          flag: "trade_inhibitor_started",
          comparison: "eq",
          value: true
        },
        disabledText: "\u4F60\u8FD8\u6CA1\u6709\u642D\u4E0A\u8FD9\u6761\u6697\u7F51\u4EA4\u6613\u7EBF\u3002"
      }
    ]
  },
  {
    id: "MEDICAL_CENTER",
    name: "\u533B\u7597\u4E2D\u5FC3",
    description: "\u767D\u8272\u7684\u6D88\u6BD2\u6C34\u5473\u63A9\u76D6\u4E86\u4E00\u5207\u3002",
    narrative: "\u8FD9\u91CC\u63A5\u6536\u53D7\u4F24\u7684\u54E8\u5175\uFF0C\u4E5F\u5904\u7406\u201C\u62A5\u5E9F\u201D\u7684\u5B9E\u9A8C\u54C1\u3002",
    themeColor: "border-teal-500 text-teal-500",
    zone: "WHITE_CORE",
    openHour: 0,
    closeHour: 24,
    travelStaminaCost: 5,
    entrySanityCost: 0,
    actions: [
      {
        id: "health_check",
        label: "\u4F53\u68C0",
        description: "\u68C0\u67E5\u5404\u9879\u8EAB\u4F53\u6307\u6807\u3002",
        staminaCost: 5,
        timeCost: 1,
        changes: [],
        resultLog: "\u4E00\u5207\u6307\u6807\u6B63\u5E38\u3002"
      },
      {
        id: "buy_medicine",
        label: "\u7533\u8BF7\u836F\u7269",
        description: "\u83B7\u53D6\u9547\u9759\u5242\u3002",
        staminaCost: 5,
        timeCost: 0.5,
        changes: [
          {
            target: "PLAYER",
            stat: "sanity",
            value: 10
          }
        ],
        resultLog: "\u4F60\u83B7\u5F97\u4E86\u4E00\u74F6\u6807\u51C6\u5242\u91CF\u7684\u9547\u9759\u5242\u3002"
      }
    ]
  },
  {
    id: "TOWER_HALL",
    name: "\u767D\u5854\u5927\u5385",
    description: "\u5B8F\u4F1F\u800C\u51B0\u51B7\u7684\u5927\u5385\u3002",
    narrative: "\u65E0\u6570\u4EBA\u5728\u8FD9\u91CC\u884C\u8272\u5306\u5306\uFF0C\u5DE8\u5927\u7684\u767D\u5854\u5FBD\u7AE0\u60AC\u6302\u5728\u9AD8\u5904\uFF0C\u6CE8\u89C6\u7740\u6240\u6709\u4EBA\u3002",
    themeColor: "border-slate-400 text-slate-600",
    zone: "WHITE_CORE",
    openHour: 6,
    closeHour: 22,
    travelStaminaCost: 5,
    entrySanityCost: 0,
    actions: [
      {
        id: "view_notice",
        label: "\u67E5\u770B\u516C\u544A",
        description: "\u67E5\u770B\u6700\u65B0\u7684\u5B98\u65B9\u901A\u544A\u3002",
        staminaCost: 0,
        timeCost: 0.5,
        changes: [],
        resultLog: "\u516C\u544A\u677F\u4E0A\u8D34\u6EE1\u4E86\u5173\u4E8E\u8FD1\u671F\u6F14\u4E60\u7684\u901A\u77E5\u3002"
      }
    ]
  },
  {
    id: "CORRIDOR",
    name: "\u5171\u9E23\u8FDE\u5ECA",
    description: "\u8FDE\u63A5\u5404\u4E2A\u533A\u57DF\u7684\u901A\u9053\u3002",
    narrative: "\u811A\u6B65\u58F0\u5728\u8FD9\u91CC\u56DE\u8361\u3002\u5076\u5C14\u80FD\u611F\u53D7\u5230\u5176\u4ED6\u5411\u5BFC\u9038\u6563\u51FA\u7684\u7CBE\u795E\u6CE2\u3002",
    themeColor: "border-gray-400 text-gray-500",
    zone: "WARM_HEARTH",
    openHour: 0,
    closeHour: 24,
    travelStaminaCost: 2,
    entrySanityCost: 0,
    actions: [
      {
        id: "walk",
        label: "\u6563\u6B65",
        description: "\u6F2B\u65E0\u76EE\u7684\u5730\u8D70\u8D70\u3002",
        staminaCost: 5,
        timeCost: 1,
        changes: [
          {
            target: "PLAYER",
            stat: "sanity",
            value: 2
          }
        ],
        resultLog: "\u4F60\u8D70\u4E86\u4E00\u5708\uFF0C\u611F\u89C9\u7A0D\u5FAE\u900F\u4E86\u53E3\u6C14\u3002"
      }
    ]
  },
  {
    id: "WASTELAND",
    name: "\u5E9F\u571F\u8FB9\u754C",
    description: "\u57CE\u5E02\u8FB9\u7F18\u7684\u8352\u829C\u4E4B\u5730\u3002",
    narrative: "\u72C2\u98CE\u5377\u7740\u6C99\u783E\uFF0C\u8FD9\u91CC\u662F\u6587\u660E\u7684\u5C3D\u5934\u3002",
    themeColor: "border-yellow-700 text-yellow-700",
    zone: "GRAY_ZONE",
    openHour: 0,
    closeHour: 24,
    travelStaminaCost: 20,
    entrySanityCost: 15,
    actions: [
      {
        id: "scavenge",
        label: "\u641C\u5BFB",
        description: "\u5BFB\u627E\u65E7\u65F6\u4EE3\u7684\u9057\u7269\u3002",
        staminaCost: 30,
        timeCost: 3,
        changes: [
          {
            target: "PLAYER",
            stat: "merit",
            value: 5
          }
        ],
        resultLog: "\u4F60\u627E\u5230\u4E86\u4E00\u4E9B\u751F\u9508\u7684\u96F6\u4EF6\u3002"
      }
    ]
  },
  {
    id: "CONFINEMENT",
    name: "\u7981\u95ED\u5BA4",
    description: "\u5173\u62BC\u5931\u63A7\u54E8\u5175\u7684\u5730\u65B9\u3002",
    narrative: "\u538B\u6291\u7684\u9759\u9ED8\uFF0C\u5899\u58C1\u4E0A\u4F3C\u4E4E\u8FD8\u6B8B\u7559\u7740\u6293\u75D5\u3002",
    themeColor: "border-red-900 text-red-900",
    zone: "IRON_CAGE",
    openHour: 0,
    closeHour: 24,
    travelStaminaCost: 5,
    entrySanityCost: 20,
    actions: [
      {
        id: "visit_prisoner",
        label: "\u63A2\u89C6",
        description: "\u67E5\u770B\u88AB\u5173\u62BC\u8005\u7684\u60C5\u51B5\u3002",
        staminaCost: 10,
        timeCost: 1,
        changes: [],
        resultLog: "\u91CC\u9762\u7684\u4EBA\u6CA1\u6709\u4EFB\u4F55\u53CD\u5E94\u3002"
      }
    ]
  },
  {
    id: "ILLEGAL_CLINIC",
    name: "\u9ED1\u8BCA\u6240",
    description: "\u85CF\u5728\u9634\u5F71\u91CC\u7684\u975E\u6CD5\u533B\u7597\u70B9\u3002",
    narrative: "\u5145\u6EE1\u4E86\u52A3\u8D28\u6D88\u6BD2\u6C34\u548C\u8840\u8165\u5473\u3002",
    themeColor: "border-purple-800 text-purple-800",
    zone: "GRAY_ZONE",
    openHour: 22,
    closeHour: 6,
    travelStaminaCost: 10,
    entrySanityCost: 10,
    actions: [
      {
        id: "surgery",
        label: "\u975E\u6CD5\u6539\u9020",
        description: "\u98CE\u9669\u6781\u9AD8\u7684\u8089\u4F53\u6539\u9020\u3002",
        staminaCost: 50,
        timeCost: 5,
        changes: [
          {
            target: "PLAYER",
            stat: "shielding",
            value: 10
          },
          {
            target: "PLAYER",
            stat: "sanity",
            value: -20
          }
        ],
        resultLog: "\u8FC7\u7A0B\u6781\u5176\u75DB\u82E6\uFF0C\u4F46\u4F60\u611F\u89C9\u5230\u5C4F\u969C\u4F3C\u4E4E\u53D8\u5F3A\u4E86\u3002"
      }
    ]
  }
];

// content/locations.ts
var LOCATIONS = loadLocations(locations_default);
var ALL_ACTIONS = LOCATIONS.flatMap(
  (l) => l.actions.map((a) => ({ id: a.id, label: a.label, locationName: l.name }))
);

// content/data/calendar.json
var calendar_default = {
  seasons: [
    {
      id: "COLD_AWAKEN",
      name: "\u5BD2\u9192",
      narrative: "\u971C\u4ECE\u5854\u58C1\u4E00\u5C42\u5C42\u5265\u843D\uFF0C\u54E8\u5175\u5728\u6668\u96FE\u91CC\u54B3\u51FA\u767D\u6C14\u3002"
    },
    {
      id: "GREEN_TIDE",
      name: "\u7EFF\u6F6E",
      narrative: "\u6E29\u5BA4\u7684\u85E4\u8513\u722C\u6EE1\u56DE\u5ECA\uFF0C\u8FDE\u6EE4\u8FC7\u7684\u7A7A\u6C14\u90FD\u5E26\u4E00\u70B9\u751C\u5473\u3002"
    },
    {
      id: "LONG_ASH",
      name: "\u957F\u70EC",
      narrative: "\u7070\u70EC\u8FDE\u6708\u4E0D\u6563\uFF0C\u6EE4\u6BD2\u7F50\u7684\u6D88\u8017\u7FFB\u4E86\u4E00\u500D\u3002"
    },
    {
      id: "DEEP_WHITE",
      name: "\u6DF1\u767D",
      narrative: "\u96EA\u5C01\u4F4F\u4E0B\u5C42\u5165\u53E3\uFF0C\u767D\u5854\u50CF\u4E00\u6839\u63D2\u8FDB\u4E91\u91CC\u7684\u767D\u9AA8\u3002"
    }
  ],
  festivals: [
    {
      id: "WHITE_TOWER_DAY",
      name: "\u767D\u5854\u7EAA\u5FF5\u65E5",
      month: 3,
      day: 15,
      durationDays: 1,
      narrative: "\u5168\u5854\u9E23\u7B1B\u4E09\u58F0\uFF0C\u8FDE\u7981\u95ED\u5BA4\u91CC\u7684\u4EBA\u90FD\u9192\u4E86\u3002"
    }
  ],
  schedules: {
    JULIAN: [
      {
        locationId: "GARDEN",
        when: {
          fromHour: 8,
          toHour: 18
        },
        label: "\u767D\u65E5\u7167\u770B\u6E29\u5BA4"
      },
      {
        locationId: "MEDICAL_CENTER",
        when: {
          fromHour: 18,
          toHour: 22,
          weekdays: [
            0,
            1,
            2,
            3,
            4
          ]
        },
        label: "\u5DE5\u4F5C\u65E5\u591C\u95F4\u503C\u73ED"
      },
      {
        absent: true,
        when: {
          fromHour: 22,
          toHour: 2
        },
        label: "\u6DF1\u591C\u4E0D\u5728\u4EFB\u4F55\u5730\u70B9"
      },
      {
        locationId: "DORM",
        when: {
          eventsCompleted: [
            "MEET_JULIAN"
          ],
          fromHour: 20,
          toHour: 23
        },
        label: "\u7F81\u7ECA\u540E\u591C\u8BBF"
      }
    ],
    SAMUEL: []
  }
};

// content/calendar.ts
var CALENDAR = loadCalendar(calendar_default);
var SEASONS = CALENDAR.seasons;
var FESTIVALS = CALENDAR.festivals;
var SCHEDULES = CALENDAR.schedules;

// content/data/combats.json
var combats_default = {
  version: 1,
  globals: {
    roundLimit: 12,
    successLine: 40,
    sootheBase: 2,
    empathyDiv: 25,
    cravingDiv: 15,
    shieldDiv: 20,
    sootheMin: 1,
    pacifyShieldCut: 25,
    pacifyBase: 1,
    pacifyCravingDiv: 30,
    guardReduce: 0.35,
    guardRecoverBase: 2,
    guardRecoverShieldDiv: 25,
    damageBase: 8,
    brutalityDiv: 10,
    shieldingDamageScale: 200
  },
  tiers: [
    {
      maxPollution: 40,
      regen: 0,
      label: "\u51B7\u9759"
    },
    {
      maxPollution: 60,
      regen: 1,
      label: "\u8E81\u52A8"
    },
    {
      maxPollution: 80,
      regen: 2,
      label: "\u72C2\u5316"
    },
    {
      maxPollution: 100,
      regen: 3,
      label: "\u66B4\u8D70"
    }
  ],
  encounters: [
    {
      id: "combat_samuel_01",
      title: "\u79E9\u5E8F\u7684\u88C2\u7F1D",
      characterId: "SAMUEL",
      startNarrative: "\u4E2D\u592E\u6307\u6325\u90E8\u7684\u5168\u606F\u6570\u636E\u6D41\u505C\u5728\u540C\u4E00\u5E27\u3002\u4ED6\u7684\u5FC3\u9632\u539A\u5F97\u8FDE\u7A7A\u6C14\u90FD\u5728\u54CD\u2014\u2014\u5B8C\u7F8E\u7684\u3001\u65E0\u61C8\u53EF\u51FB\u7684\u3001\u628A\u4F60\u9694\u7EDD\u5728\u5916\u7684\u5899\u3002\u5899\u540E\u9762\u6709\u4EBA\u5728\u53D1\u6296\uFF0C\u90A3\u624D\u662F\u4F60\u8981\u627E\u7684\u4EBA\u3002",
      entry: {
        locationId: "CENTRAL_COMMAND",
        minPollution: 55,
        minSanity: 25
      },
      rewards: {
        onWin: {
          pollutionDelta: 0,
          craving: 3,
          paranoia: 0,
          brutality: -2,
          playerEmpathy: 2,
          playerShielding: 1,
          playerMerit: 1,
          setFlags: {
            combat_won_samuel_01: true
          },
          nextEventId: null,
          timeCost: 2
        },
        onLoseSanity: {
          pollutionDelta: 8,
          craving: 0,
          paranoia: 2,
          brutality: 0,
          playerEmpathy: 0,
          playerShielding: 0,
          playerMerit: 0,
          setFlags: {},
          nextEventId: null,
          timeCost: 2
        },
        onLoseTimeout: {
          pollutionDelta: 4,
          craving: 0,
          paranoia: 0,
          brutality: 0,
          playerEmpathy: 0,
          playerShielding: 0,
          playerMerit: 0,
          setFlags: {},
          nextEventId: null,
          timeCost: 2
        },
        onRetreat: {
          pollutionDelta: 0,
          craving: 0,
          paranoia: 0,
          brutality: 0,
          playerEmpathy: 0,
          playerShielding: 0,
          playerMerit: 0,
          setFlags: {},
          nextEventId: null,
          timeCost: 1
        }
      }
    },
    {
      id: "combat_zero_01",
      title: "\u6697\u57DF\u6DF1\u5904\u7684\u773C\u775B\uFF1AZ",
      characterId: "ZERO",
      startNarrative: "\u9713\u8679\u706F\u5728\u4ED6\u80CC\u540E\u7184\u706D\u3002\u4ED6\u6CA1\u6709\u56DE\u5934\uFF0C\u4F46\u4F60\u5DF2\u7ECF\u5728\u4ED6\u7684\u7CBE\u795E\u57DF\u91CC\u4E86\u2014\u2014\u8FD9\u91CC\u6CA1\u6709\u5899\uFF0C\u6CA1\u6709\u5730\uFF0C\u53EA\u6709\u4E00\u7247\u6B63\u5728\u89C2\u5BDF\u4F60\u7684\u9ED1\u6697\u3002\u4ED6\u4E60\u60EF\u4E86\u88AB\u8FFD\u6355\uFF0C\u4E0D\u4E60\u60EF\u88AB\u4EBA\u89E6\u5230\u3002",
      entry: {
        locationId: "BLACK_MARKET",
        minPollution: 60,
        minSanity: 30
      },
      rewards: {
        onWin: {
          pollutionDelta: 0,
          craving: 3,
          paranoia: 0,
          brutality: -2,
          playerEmpathy: 2,
          playerShielding: 1,
          playerMerit: 1,
          setFlags: {
            combat_won_zero_01: true
          },
          nextEventId: null,
          timeCost: 2
        },
        onLoseSanity: {
          pollutionDelta: 8,
          craving: 0,
          paranoia: 2,
          brutality: 0,
          playerEmpathy: 0,
          playerShielding: 0,
          playerMerit: 0,
          setFlags: {},
          nextEventId: null,
          timeCost: 2
        },
        onLoseTimeout: {
          pollutionDelta: 4,
          craving: 0,
          paranoia: 0,
          brutality: 0,
          playerEmpathy: 0,
          playerShielding: 0,
          playerMerit: 0,
          setFlags: {},
          nextEventId: null,
          timeCost: 2
        },
        onRetreat: {
          pollutionDelta: 0,
          craving: 0,
          paranoia: 0,
          brutality: 0,
          playerEmpathy: 0,
          playerShielding: 0,
          playerMerit: 0,
          setFlags: {},
          nextEventId: null,
          timeCost: 1
        }
      }
    },
    {
      id: "combat_alex_new",
      title: "\u8BAD\u7EC3",
      characterId: "ALEX",
      startNarrative: "",
      entry: {
        locationId: "TRAINING_GROUND",
        minPollution: 55,
        minSanity: 50
      },
      rewards: {
        onWin: {
          pollutionDelta: 0,
          craving: 0,
          paranoia: 0,
          brutality: 0,
          playerEmpathy: 0,
          playerShielding: 0,
          playerMerit: 0,
          setFlags: {},
          nextEventId: null,
          timeCost: 2
        },
        onLoseSanity: {
          pollutionDelta: 0,
          craving: 0,
          paranoia: 0,
          brutality: 0,
          playerEmpathy: 0,
          playerShielding: 0,
          playerMerit: 0,
          setFlags: {},
          nextEventId: null,
          timeCost: 2
        },
        onLoseTimeout: {
          pollutionDelta: 0,
          craving: 0,
          paranoia: 0,
          brutality: 0,
          playerEmpathy: 0,
          playerShielding: 0,
          playerMerit: 0,
          setFlags: {},
          nextEventId: null,
          timeCost: 2
        },
        onRetreat: {
          pollutionDelta: 0,
          craving: 0,
          paranoia: 0,
          brutality: 0,
          playerEmpathy: 0,
          playerShielding: 0,
          playerMerit: 0,
          setFlags: {},
          nextEventId: null,
          timeCost: 1
        }
      }
    },
    {
      id: "combat_alex_new_2",
      title: "\u5361\u65AF\u5E15\u8BAD\u7EC3\u573A1\u6218\u6597",
      characterId: "SAMUEL",
      startNarrative: "\u4F60\u5F3A\u884C\u8FDB\u5165\u4E86\u5361\u65AF\u5E15\u7684\u7CBE\u795E\u6D77\u3002",
      entry: {
        locationId: "TRAINING_GROUND",
        minPollution: 70,
        minSanity: 35
      },
      rewards: {
        onWin: {
          pollutionDelta: -15,
          craving: 2,
          paranoia: 1,
          brutality: -5,
          playerEmpathy: 5,
          playerShielding: 3,
          playerMerit: 3,
          setFlags: {},
          nextEventId: null,
          timeCost: 2
        },
        onLoseSanity: {
          pollutionDelta: 10,
          craving: -5,
          paranoia: 5,
          brutality: 2,
          playerEmpathy: 0,
          playerShielding: 0,
          playerMerit: -3,
          setFlags: {},
          nextEventId: null,
          timeCost: 2
        },
        onLoseTimeout: {
          pollutionDelta: 5,
          craving: -3,
          paranoia: 4,
          brutality: -2,
          playerEmpathy: 0,
          playerShielding: 0,
          playerMerit: -3,
          setFlags: {},
          nextEventId: null,
          timeCost: 2
        },
        onRetreat: {
          pollutionDelta: 0,
          craving: -1,
          paranoia: 0,
          brutality: 0,
          playerEmpathy: 0,
          playerShielding: 0,
          playerMerit: -1,
          setFlags: {},
          nextEventId: null,
          timeCost: 1
        }
      }
    },
    {
      id: "combat_alex_new_3",
      title: "\u65B0\u6218\u6597",
      characterId: "ZERO",
      startNarrative: "",
      entry: {
        locationId: "ILLEGAL_CLINIC",
        chance: 0.25,
        minPollution: 55,
        minSanity: 35
      },
      rewards: {
        onWin: {
          pollutionDelta: 0,
          craving: 0,
          paranoia: 0,
          brutality: 0,
          playerEmpathy: 0,
          playerShielding: 0,
          playerMerit: 0,
          setFlags: {},
          nextEventId: null,
          timeCost: 2
        },
        onLoseSanity: {
          pollutionDelta: 0,
          craving: 0,
          paranoia: 0,
          brutality: 0,
          playerEmpathy: 0,
          playerShielding: 0,
          playerMerit: 0,
          setFlags: {},
          nextEventId: null,
          timeCost: 2
        },
        onLoseTimeout: {
          pollutionDelta: 0,
          craving: 0,
          paranoia: 0,
          brutality: 0,
          playerEmpathy: 0,
          playerShielding: 0,
          playerMerit: 0,
          setFlags: {},
          nextEventId: null,
          timeCost: 2
        },
        onRetreat: {
          pollutionDelta: 0,
          craving: 0,
          paranoia: 0,
          brutality: 0,
          playerEmpathy: 0,
          playerShielding: 0,
          playerMerit: 0,
          setFlags: {},
          nextEventId: null,
          timeCost: 1
        }
      }
    }
  ]
};

// content/combats.ts
var COMBATS = loadCombats(combats_default);
var COMBAT_GLOBALS = COMBATS.globals;
var COMBAT_TIERS = COMBATS.tiers;
var COMBAT_ENCOUNTERS = COMBATS.encounters;

// content/data/labels.json
var labels_default = {
  version: 1,
  player: {
    stamina: "\u4F53\u529B",
    sanity: "\u7406\u667A",
    empathy: "\u758F\u5BFC\u529B",
    shielding: "\u5C4F\u969C",
    merit: "\u540D\u671B",
    cleanliness: "\u6E05\u6D01\u5EA6",
    day: "\u5929\u6570"
  },
  characters: {
    craving: "\u597D\u611F",
    paranoia: "\u56FA\u6267",
    pollution: "\u4FB5\u8680\u5EA6",
    brutality: "\u623E\u6C14",
    shielding: "\u5FC3\u9632"
  }
};

// content/labels.ts
var data = loadLabels(labels_default);
var LABELS = data;
var PLAYER_STAT_LABELS = data.player;
var CHAR_STAT_LABELS = data.characters;
var playerStatLabel = (key) => PLAYER_STAT_LABELS[key] ?? key;
var charStatLabel = (key) => CHAR_STAT_LABELS[key] ?? key;

// content/data/chats.json
var chats_default = {
  version: 1,
  chats: {
    ALEX: {
      initial: {
        prompt: "\u6709\u4E8B\uFF1F",
        options: [
          {
            text: "\u6CA1\u4EC0\u4E48\uFF0C\u5C31\u662F\u60F3\u548C\u4F60\u8BF4\u8BF4\u8BDD\u3002",
            reply: "\u2026\u2026\u65E0\u804A\u3002",
            nextState: "initial",
            changes: [
              {
                target: "ALEX",
                stat: "craving",
                value: 2
              }
            ]
          },
          {
            text: "\u542C\u8BF4\u4F60\u6700\u8FD1\u5728\u8BAD\u7EC3\u573A\u5F88\u70E6\u8E81\u3002",
            reply: "\u548C\u4F60\u65E0\u5173\u3002\u522B\u591A\u7BA1\u95F2\u4E8B\u3002",
            nextState: "initial",
            changes: [
              {
                target: "ALEX",
                stat: "brutality",
                value: 1
              },
              {
                target: "ALEX",
                stat: "craving",
                value: -1
              }
            ]
          }
        ]
      }
    },
    SAMUEL: {
      initial: {
        prompt: "\u6709\u4F55\u8D35\u5E72\uFF1F",
        options: [
          {
            text: "\u5411\u60A8\u95EE\u597D\uFF0C\u6307\u6325\u5B98\u3002",
            reply: "\u6536\u5230\u4E86\u3002\u767D\u5854\u7684\u79E9\u5E8F\u9700\u8981\u6BCF\u4E2A\u4EBA\u606A\u5C3D\u804C\u5B88\u3002",
            nextState: "initial",
            changes: [
              {
                target: "SAMUEL",
                stat: "craving",
                value: 2
              },
              {
                target: "PLAYER",
                stat: "merit",
                value: 1
              }
            ]
          },
          {
            text: "\u4F60\u4F3C\u4E4E\u603B\u662F\u5728\u5FD9\u3002",
            reply: "\u7EF4\u6301\u8FD9\u5EA7\u5854\u7684\u8FD0\u8F6C\u9700\u8981\u4ED8\u51FA\u4EE3\u4EF7\u3002",
            nextState: "initial"
          },
          {
            text: "\u4F60\u7684\u7CBE\u795E\u5C4F\u969C\u5F88\u5B8C\u7F8E\u3002",
            reply: "\u8C22\u8C22\u3002\u5B8C\u7F8E\u7684\u5C4F\u969C\u662F\u62B5\u5FA1\u4E00\u5207\u6DF7\u4E71\u7684\u57FA\u7840\u3002",
            nextState: "initial",
            changes: [
              {
                target: "SAMUEL",
                stat: "craving",
                value: 1
              },
              {
                target: "SAMUEL",
                stat: "paranoia",
                value: 2
              }
            ]
          }
        ]
      }
    },
    JULIAN: {
      initial: {
        prompt: "\u4F60\u8054\u7CFB\u6211\u4E86\u2026\u6211\u5F88\u5F00\u5FC3\u3002",
        options: [
          {
            text: "\u4F60\u4ECA\u5929\u611F\u89C9\u600E\u4E48\u6837\uFF1F",
            reply: "\u770B\u5230\u4F60\u7684\u6D88\u606F\uFF0C\u611F\u89C9\u597D\u591A\u4E86\u3002\u4F60\u5462\uFF0C\u4ECA\u5929\u7D2F\u4E0D\u7D2F\uFF1F",
            nextState: "initial",
            changes: [
              {
                target: "JULIAN",
                stat: "craving",
                value: 3
              }
            ]
          },
          {
            text: "\u82B1\u56ED\u91CC\u7684\u82B1\u8FD8\u597D\u5417\uFF1F",
            reply: "\u5B83\u4EEC\u90FD\u5F88\u597D\uFF0C\u5C31\u50CF\u6211\u4E00\u6837\uFF0C\u90FD\u5728\u7B49\u7740\u4F60\u6765\u770B\u6211\u4EEC\u3002",
            nextState: "initial",
            changes: [
              {
                target: "JULIAN",
                stat: "craving",
                value: 2
              }
            ]
          }
        ]
      }
    },
    ZERO: {
      initial: {
        prompt: "\u2026\u2026\u4F60\u662F\u8C01\u3002",
        options: [
          {
            text: "\u4E00\u4E2A\u60F3\u4E86\u89E3\u4F60\u7684\u4EBA\u3002",
            reply: "\u2026\u2026\u4E86\u89E3\uFF1F\u5728\u5E95\u5C42\uFF0C\u4E86\u89E3\u662F\u5962\u4F88\u54C1\uFF0C\u4E5F\u662F\u6700\u5371\u9669\u7684\u4E1C\u897F\u3002",
            nextState: "initial",
            changes: [
              {
                target: "ZERO",
                stat: "paranoia",
                value: 2
              }
            ]
          },
          {
            text: "\u4F60\u4E0A\u6B21\u63D0\u5230\u7684\u201C\u5E7D\u7075\u201D\u662F\u4EC0\u4E48\uFF1F",
            reply: "\u4E0D\u8BE5\u95EE\u7684\u522B\u95EE\u3002",
            nextState: "initial"
          }
        ]
      }
    }
  }
};

// content/chats.ts
var CHATS = loadChats(chats_default);

// content/data/tides.json
var tides_default = {
  version: 1,
  globals: {
    base: 70,
    kCraving: 0.4,
    kEmpathy: 0.3,
    kParanoia: 0.5,
    kPollution: 0.2,
    tierObey: 70,
    tierDiscount: 40,
    teamSize: 3,
    roundLimit: 12,
    lineInit: 100,
    prepWindowDays: 3,
    masteryOn: false,
    masteryW1: 0.7,
    masteryW2: 0.3
  },
  bondTiers: [
    { minCraving: 0, label: "\u964C\u751F", strengthScale: 0.7 },
    { minCraving: 25, label: "\u521D\u6B65\u4FE1\u8D56", strengthScale: 0.7 },
    { minCraving: 50, label: "\u5E76\u80A9", strengthScale: 0.85 },
    { minCraving: 75, label: "\u7F81\u7ECA", strengthScale: 1 },
    { minCraving: 90, label: "\u8A93\u7EA6", strengthScale: 1.15 }
  ],
  defyBehaviors: {
    STRIKE_OBEY: { kind: "WASTE", changes: [], log: "" },
    STRIKE_DISCOUNT: { kind: "WASTE", changes: [], log: "" },
    STRIKE_DEFY: { kind: "SELF_POLLUTION", changes: [{ target: "PLAYER", stat: "sanity", value: -2 }], log: "\u4ED6\u504F\u8FC7\u5934\uFF1A\u300C\u4F60\u81EA\u5DF1\u53BB\u3002\u300D" },
    GUARD_OBEY: { kind: "WASTE", changes: [], log: "" },
    GUARD_DISCOUNT: { kind: "WASTE", changes: [], log: "" },
    GUARD_DEFY: { kind: "FRIENDLY_FIRE", changes: [{ target: "PLAYER", stat: "shielding", value: -3 }], log: "\u4ED6\u64A4\u4E86\u9632\u7EBF\uFF0C\u4EFB\u7531\u51B2\u51FB\u7A7F\u8FC7\u9635\u5217\u3002" },
    SOOTHE_OBEY: { kind: "WASTE", changes: [], log: "" },
    SOOTHE_DISCOUNT: { kind: "WASTE", changes: [], log: "" },
    SOOTHE_DEFY: { kind: "SELF_POLLUTION", changes: [{ target: "PLAYER", stat: "sanity", value: -2 }], log: "\u4ED6\u7529\u5F00\u4F60\u7684\u624B\uFF0C\u4FB5\u8680\u53C8\u6DF1\u4E86\u4E00\u5C42\u3002" },
    RETREAT_OBEY: { kind: "WASTE", changes: [], log: "" },
    RETREAT_DISCOUNT: { kind: "WASTE", changes: [], log: "" },
    RETREAT_DEFY: { kind: "WASTE", changes: [], log: "\u4ED6\u7AD9\u7740\u4E0D\u52A8\uFF0C\u4E0D\u80AF\u64A4\u3002" }
  },
  sootheRules: {
    sootheWindowRounds: 4,
    soothePerRound: 10,
    sootheStaminaCost: 8,
    sootheObeyBonus: 10
  },
  forms: [
    {
      formId: "ASSAULT",
      name: "\u5F3A\u653B\u9635",
      outputScale: 1.2,
      outputRoleBonus: 1.2,
      lineDamageScale: 1.1,
      sanityScale: 1,
      pollutionScale: 1,
      defyDrag: 0.8,
      defySanityScale: 1,
      holdPollutionScale: 0.5,
      tutorialUnlocked: true
    },
    {
      formId: "AEGIS",
      name: "\u5B88\u62A4\u9635",
      outputScale: 0.6,
      outputRoleBonus: 1,
      lineDamageScale: 0.6,
      sanityScale: 0.7,
      pollutionScale: 1,
      defyDrag: 0.8,
      defySanityScale: 0.8,
      holdPollutionScale: 0.5,
      tutorialUnlocked: true
    },
    {
      formId: "SKIRMISH",
      name: "\u6E38\u730E\u9635",
      outputScale: 0.9,
      outputRoleBonus: 1,
      lineDamageScale: 1,
      sanityScale: 1,
      pollutionScale: 0.6,
      defyDrag: 1,
      defySanityScale: 1,
      holdPollutionScale: 0.5,
      tutorialUnlocked: false
    }
  ],
  roleThresholds: {
    outputRoleMinBrutality: 60,
    guardRoleMaxPollution: 40,
    guardRoleMaxParanoia: 70,
    synergyMinCraving: 50
  },
  synergy: {
    pincerScale: 1.3,
    pincerSynergyBonus: 0.05,
    doubleSootheMaxTargets: 2,
    rotatePollutionScale: 0.7,
    steadyReduce: 0.1,
    steadyGuardBonus: 0.03,
    soloLineHit: 10
  },
  hpConfig: {
    presentationMode: "AGGREGATE",
    perUnit: 5,
    waveBannerTemplate: "\u7B2C{N}\u6CE2\u866B\u6F6E\u6D8C\u6765\uFF01"
  },
  logConfig: {
    logEvents: ["COMMAND_RESULT", "DEFY", "DISABLE", "WAVE", "SOOTHE", "SYNERGY", "BIG_HIT"],
    floatEvents: ["SMALL_POLLUTION", "SHIELD_REGEN", "ROLE_HINT"],
    logLineMaxLength: 60
  },
  pollutionRising: {
    biteGain: 12,
    mistGain: 8,
    disableThreshold: 75,
    pollutionMin: 0,
    pollutionMax: 100
  },
  tides: [
    {
      id: "tide_tutorial_night1",
      title: "\u7B2C\u4E00\u591C \xB7 \u6F6E\u6C50\u521D\u9E23",
      tutorial: true,
      isMain: false,
      minDay: 1,
      startNarrative: "\u8B66\u62A5\u5728\u7B2C\u4E00\u591C\u54CD\u8D77\u3002\u4E09\u4E2A\u4EBA\u88AB\u63A8\u5230\u4F60\u9762\u524D\u2014\u2014\u4F60\u8FD8\u6765\u4E0D\u53CA\u8BFB\u61C2\u4ED6\u4EEC\uFF0C\u6F6E\u58F0\u5DF2\u7ECF\u5230\u4E86\u5899\u5916\u3002",
      strength: {
        waveCount: 7,
        durabilityPerWave: 24,
        attackScale: 1
      },
      eligibility: {
        minCraving: 0,
        maxPollution: 100,
        maxParanoia: 100
      },
      eligibilityOverrides: {},
      tutorialOverrides: {
        ALEX: {
          obeyOverride: 76,
          statOverrides: { paranoia: 50, brutality: 70 }
        },
        JULIAN: {
          obeyOverride: 66,
          statOverrides: { brutality: 65 }
        },
        SAMUEL: {
          pollutionOverride: 80,
          obeyOverride: 36,
          sootheTeachingTarget: true,
          forceCommand: "SOOTHE"
        }
      },
      tutorialSetup: {
        forcedRoster: ["ALEX", "JULIAN", "SAMUEL"],
        guaranteedWin: true,
        teachingTiers: 3
      },
      waves: [
        { index: 1, durability: 24, pattern: "BITE", scale: 1, announce: "\u7B2C\u4E00\u6CE2\u649E\u4E0A\u6765\u4E86\u3002\u6709\u4EBA\u7684\u4FB5\u8680\u6761\u5DF2\u7ECF\u7EA2\u5F97\u53D1\u4EAE\u2014\u2014\u5148\u7A33\u4F4F\u4ED6\u3002" },
        { index: 2, durability: 24, pattern: "BITE", scale: 1, announce: "\u7167\u505A\u3002\u623E\u6C14\u662F\u4ED6\u7684\u8F93\u51FA\uFF0C\u670D\u4ECE\u5EA6\u51B3\u5B9A\u4ED6\u542C\u591A\u5C11\u3002" },
        { index: 3, durability: 24, pattern: "BITE", scale: 1, announce: "\u4ED6\u8FDF\u7591\u4E86\u4E00\u77AC\uFF0C\u53EA\u505A\u5230\u4E00\u534A\u3002" },
        { index: 4, durability: 24, pattern: "SHRIEK", scale: 1, announce: "\u56FA\u6267\u6700\u9AD8\u7684\u90A3\u4E2A\u504F\u8FC7\u5934\u2014\u2014\u4ED6\u6CA1\u542C\u4F60\u7684\u3002" },
        { index: 5, durability: 24, pattern: "SHRIEK", scale: 1, announce: "\u5C16\u5578\u76F4\u51B2\u4F60\u7684\u7406\u667A\u3002\u5C4F\u969C\u8D8A\u9AD8\uFF0C\u51CF\u5F97\u8D8A\u591A\u3002" },
        { index: 6, durability: 24, pattern: "MIST", scale: 1, announce: "\u4FB5\u8680\u96FE\u6F2B\u8FC7\u6765\uFF0C\u4FB5\u8680\u6761\u53C8\u6DA8\u4E86\u3002\u518D\u758F\u5BFC\u4E00\u6B21\uFF0C\u80FD\u538B\u591A\u5C11\u7B97\u591A\u5C11\u3002" },
        { index: 7, durability: 24, pattern: "BITE", scale: 1, announce: "\u6700\u540E\u4E00\u6CE2\u3002\u5B88\u5230\u5929\u4EAE\u2014\u2014\u4ED6\u4EEC\u4FB5\u8680\u7684\u6700\u540E\u6570\u503C\uFF0C\u4F1A\u8DDF\u7740\u56DE\u5230\u5E73\u65E5\u3002" }
      ],
      rewards: {
        onWin: {
          perSentinelChanges: {
            ALEX: [{ target: "ALEX", stat: "craving", value: 2 }],
            JULIAN: [{ target: "JULIAN", stat: "craving", value: 2 }],
            SAMUEL: [{ target: "SAMUEL", stat: "paranoia", value: -1 }]
          },
          playerChanges: [{ target: "PLAYER", stat: "merit", value: 1 }],
          lineDelta: 0,
          setFlags: { tutorial_cleared: true },
          nextEventId: null,
          timeCost: 2
        },
        onLoseSanity: {
          perSentinelChanges: {
            ALEX: [],
            JULIAN: [],
            SAMUEL: []
          },
          playerChanges: [{ target: "PLAYER", stat: "merit", value: -1 }],
          lineDelta: -2,
          setFlags: {},
          nextEventId: null,
          timeCost: 2
        },
        onLoseLine: {
          perSentinelChanges: {
            ALEX: [],
            JULIAN: [],
            SAMUEL: []
          },
          playerChanges: [{ target: "PLAYER", stat: "merit", value: -1 }],
          lineDelta: -2,
          setFlags: {},
          nextEventId: null,
          timeCost: 2
        },
        onLoseTimeout: {
          perSentinelChanges: {
            ALEX: [],
            JULIAN: [],
            SAMUEL: []
          },
          playerChanges: [{ target: "PLAYER", stat: "merit", value: -1 }],
          lineDelta: -1,
          setFlags: {},
          nextEventId: null,
          timeCost: 2
        },
        onRetreat: {
          perSentinelChanges: {
            ALEX: [],
            JULIAN: [],
            SAMUEL: []
          },
          playerChanges: [],
          lineDelta: 0,
          setFlags: {},
          nextEventId: null,
          timeCost: 1
        }
      },
      tutorialSteps: [
        { stepId: "S1", phase: "FORM", target: "roster", hint: "\u8FD9\u4E09\u4E2A\u4EBA\u4ECA\u591C\u8DDF\u4F60\u5B88\u5854\u3002\u70B9\u3010\u786E\u8BA4\u7F16\u961F\u3011\u3002", expectedAction: "CONFIRM_ROSTER" },
        { stepId: "S2", phase: "FORM", target: "stat:ALEX:brutality", hint: "\u623E\u6C14\uFF0C\u662F\u4ED6\u80FD\u6253\u591A\u72E0\u3002", expectedAction: "CLICK_HIGHLIGHT", correctiveHint: "\u70B9\u4EAE\u7684\u90A3\u4E2A\u6570\u5B57\u2014\u2014\u623E\u6C14\u3002", round: 0 },
        { stepId: "S3", phase: "FORM", target: "stat:JULIAN:paranoia", hint: "\u56FA\u6267\uFF0C\u662F\u4ED6\u542C\u4E0D\u542C\u4F60\u7684\u3002", expectedAction: "CLICK_HIGHLIGHT", correctiveHint: "\u70B9\u4EAE\u7684\u90A3\u4E2A\u6570\u5B57\u2014\u2014\u56FA\u6267\u3002", round: 0 },
        { stepId: "S4", phase: "FORM", target: "stat:SAMUEL:pollution", hint: "\u4FB5\u8680\u8FC7\u9AD8\u7684\u4EBA\uFF0C\u4F1A\u5931\u80FD\u2014\u2014\u770B\uFF0C\u4ED6\u7684\u6761\u7EA2\u4E86\u3002", expectedAction: "CLICK_HIGHLIGHT", correctiveHint: "\u70B9\u4EAE\u7684\u7EA2\u6761\u2014\u2014\u4FB5\u8680\u3002", round: 0 },
        { stepId: "S5", phase: "BATTLE", round: 1, target: "forms", hint: "\u6BCF\u56DE\u5408\u5148\u7ED9\u5168\u961F\u9009\u4E00\u4E2A\u9635\u3002\u4ECA\u591C\u7528\u3010\u5F3A\u653B\u9635\u3011\u3002", expectedAction: "SELECT_FORM:ASSAULT", correctiveHint: "\u9009\u4EAE\u7684\u6309\u94AE\u2014\u2014\u3010\u5F3A\u653B\u9635\u3011\u3002" },
        { stepId: "S6", phase: "BATTLE", round: 1, target: "orders", hint: "\u4ED6\u662F\u5411\u5BFC\u8981\u7BA1\u7684\u4EBA\u2014\u2014\u70B9\u3010\u758F\u5BFC\u3011\uFF0C\u6307\u5B9A\u8428\u7F2A\u5C14\u3002", expectedAction: "SOOTHE:SAMUEL", correctiveHint: "\u758F\u5BFC\u8981\u6307\u5B9A\u4FB5\u8680\u8FC7\u9AD8\u7684\u4EBA\u2014\u2014\u518D\u8BD5\u4E00\u6B21\u3002" },
        { stepId: "S6e", phase: "BATTLE", round: 1, target: "orders", hint: "\u758F\u5BFC\u8981\u6307\u5B9A\u4FB5\u8680\u8FC7\u9AD8\u7684\u4EBA\u2014\u2014\u518D\u8BD5\u4E00\u6B21\u3002", expectedAction: "SOOTHE:SAMUEL", correctiveHint: "\u9009\u8428\u7F2A\u5C14\u2014\u2014\u4ED6\u7684\u6761\u662F\u7EA2\u7684\u3002" },
        { stepId: "S7", phase: "BATTLE", round: 1, target: "hp,log", hint: "\u770B\uFF0C\u8840\u6761\u6389\u4E86\u4E00\u622A\u3002\u65E5\u5FD7\u91CC\u5199\u7740\u8C01\u505A\u4E86\u4EC0\u4E48\u3002", expectedAction: "CONTINUE" },
        { stepId: "S8", phase: "BATTLE", round: 2, target: "cards", hint: "\u670D\u4ECE\u5EA6\u843D\u5728\u4E2D\u95F4\uFF0C\u4ED6\u53EA\u505A\u5230\u4E00\u534A\u2014\u2014\u5361\u7247\u4E0A\u7528\u25D0\u8868\u793A\u3002", expectedAction: "ROUND_DONE", correctiveHint: "\u7167\u5E38\u9009\u9635\u4E0B\u4EE4\uFF0C\u770B \u25D0 \u7684\u4EBA\u600E\u4E48\u6253\u3002" },
        { stepId: "S9", phase: "BATTLE", round: 3, target: "log", hint: "\u4ED6\u6297\u547D\u4E86\u3002\u5F3A\u653B\u9635\u91CC\u4E00\u4EBA\u6297\u547D\uFF0C\u5168\u9635\u4F24\u5BB3\u90FD\u8981\u6253\u6298\u2014\u2014\u5E73\u65E5\u8981\u987A\u7740\u4ED6\u3002", expectedAction: "ROUND_DONE" },
        { stepId: "S10", phase: "BATTLE", round: 4, target: "forms", hint: "\u866B\u6F6E\u5C16\u5578\u5728\u51B2\u4F60\u7684\u7406\u667A\u3002\u6362\u6210\u3010\u5B88\u62A4\u9635\u3011\uFF0C\u51CF\u4F24\u3002", expectedAction: "SELECT_FORM:AEGIS", correctiveHint: "\u9009\u4EAE\u7684\u6309\u94AE\u2014\u2014\u3010\u5B88\u62A4\u9635\u3011\u3002" },
        { stepId: "S11", phase: "BATTLE", round: 5, target: "synergy", hint: "\u4E24\u4EBA\u90FD\u5728\uFF0C\u53EF\u4EE5\u3010\u5939\u51FB\u3011\u2014\u2014\u5355\u5175\u505A\u4E0D\u5230\u3002", expectedAction: "SYNERGY:PINCER", correctiveHint: "\u70B9\u4EAE\u7684\u3010\u5939\u51FB\u3011\uFF0C\u7136\u540E\u4E0B\u4EE4\u3002" },
        { stepId: "S12", phase: "BATTLE", round: 6, target: "orders", hint: "\u4FB5\u8680\u96FE\u53C8\u628A\u4ED6\u63A8\u9AD8\u4E86\u3002\u518D\u758F\u5BFC\u4E00\u6B21\u2014\u2014\u7A97\u53E3\u6709\u9650\uFF0C\u80FD\u538B\u591A\u5C11\u7B97\u591A\u5C11\u3002", expectedAction: "SOOTHE:SAMUEL", correctiveHint: "\u518D\u70B9\u3010\u758F\u5BFC\u3011\uFF0C\u6307\u5B9A\u8428\u7F2A\u5C14\u3002" },
        { stepId: "S13", phase: "BATTLE", round: 7, target: "hp", hint: "\u6700\u540E\u4E00\u6CE2\u3002\u5B88\u5230\u5929\u4EAE\u2014\u2014\u4ED6\u4EEC\u4FB5\u8680\u7684\u6700\u540E\u6570\u503C\uFF0C\u4F1A\u8DDF\u7740\u56DE\u5230\u5E73\u65E5\u3002", expectedAction: "ROUND_DONE" },
        { stepId: "S14", phase: "RESULT", target: "result", hint: "\u5929\u4EAE\u4E86\u3002\u5854\u8FD8\u5728\u3002", expectedAction: "END_TUTORIAL" }
      ]
    },
    {
      id: "tide_main_month1",
      title: "\u6708\u672B\u5927\u6F6E \xB7 \u521D\u4E00",
      tutorial: false,
      isMain: true,
      minDay: 30,
      startNarrative: "\u7B2C\u4E09\u5341\u4E2A\u591C\u665A\uFF0C\u6F6E\u58F0\u538B\u8FC7\u4E86\u5854\u91CC\u7684\u6240\u6709\u4EA4\u8C08\u3002\u4ECA\u665A\u6CA1\u6709\u6559\u5B66\uFF0C\u53EA\u6709\u5B88\u5854\u3002",
      strength: {
        waveCount: 3,
        durabilityPerWave: 40,
        attackScale: 1
      },
      eligibility: {
        minCraving: 30,
        maxPollution: 70,
        maxParanoia: 60
      },
      eligibilityOverrides: {
        ZERO: { minCraving: 20, maxParanoia: 80 }
      },
      tutorialOverrides: {},
      waves: [
        { index: 1, durability: 40, pattern: "BITE", scale: 1, announce: "\u6F6E\u5934\u649E\u4E0A\u524D\u6392\u3002" },
        { index: 2, durability: 40, pattern: "MIST", scale: 1.2, announce: "\u4FB5\u8680\u96FE\u704C\u6EE1\u6574\u6761\u9632\u7EBF\u3002" },
        { index: 3, durability: 40, pattern: "SHRIEK", scale: 1.2, announce: "\u6700\u6DF1\u5904\u7684\u4E1C\u897F\u5728\u5C16\u5578\u3002" }
      ],
      rewards: {
        onWin: {
          perSentinelChanges: {
            ALEX: [{ target: "ALEX", stat: "craving", value: 3 }, { target: "ALEX", stat: "brutality", value: -1 }],
            JULIAN: [{ target: "JULIAN", stat: "craving", value: 3 }],
            SAMUEL: [{ target: "SAMUEL", stat: "paranoia", value: -2 }]
          },
          playerChanges: [{ target: "PLAYER", stat: "merit", value: 5 }, { target: "PLAYER", stat: "empathy", value: 2 }],
          lineDelta: 5,
          setFlags: { tide_won_m1: true },
          nextEventId: null,
          timeCost: 2
        },
        onLoseSanity: {
          perSentinelChanges: {
            ALEX: [{ target: "ALEX", stat: "paranoia", value: 2 }],
            JULIAN: [{ target: "JULIAN", stat: "paranoia", value: 2 }],
            SAMUEL: [{ target: "SAMUEL", stat: "paranoia", value: 2 }]
          },
          playerChanges: [{ target: "PLAYER", stat: "merit", value: -5 }],
          lineDelta: -8,
          setFlags: {},
          nextEventId: null,
          timeCost: 2
        },
        onLoseLine: {
          perSentinelChanges: {
            ALEX: [{ target: "ALEX", stat: "paranoia", value: 1 }],
            JULIAN: [{ target: "JULIAN", stat: "paranoia", value: 1 }],
            SAMUEL: [{ target: "SAMUEL", stat: "paranoia", value: 1 }]
          },
          playerChanges: [{ target: "PLAYER", stat: "merit", value: -4 }],
          lineDelta: -8,
          setFlags: {},
          nextEventId: null,
          timeCost: 2
        },
        onLoseTimeout: {
          perSentinelChanges: {
            ALEX: [{ target: "ALEX", stat: "paranoia", value: 1 }],
            JULIAN: [{ target: "JULIAN", stat: "paranoia", value: 1 }],
            SAMUEL: [{ target: "SAMUEL", stat: "paranoia", value: 1 }]
          },
          playerChanges: [{ target: "PLAYER", stat: "merit", value: -3 }],
          lineDelta: -3,
          setFlags: {},
          nextEventId: null,
          timeCost: 2
        },
        onRetreat: {
          perSentinelChanges: {
            ALEX: [],
            JULIAN: [],
            SAMUEL: []
          },
          playerChanges: [],
          lineDelta: 0,
          setFlags: {},
          nextEventId: null,
          timeCost: 1
        }
      },
      tutorialSteps: []
    }
  ],
  sentinelMeta: {
    ALEX: { position: "FRONT", tags: ["\u5F3A\u653B", "\u6613\u6012"], availableAtStart: true },
    JULIAN: { position: "MID", tags: ["\u6CBB\u6108", "\u758F\u5BFC"], availableAtStart: true },
    SAMUEL: { position: "REAR", tags: ["\u63A7\u5236"], availableAtStart: true },
    ZERO: { position: "MID", tags: ["\u5F3A\u653B", "\u9690\u533F"], availableAtStart: false }
  },
  labels: {
    char_ALEX: "\u4E9A\u5386\u514B\u65AF",
    char_JULIAN: "\u5C24\u5229\u5B89",
    char_SAMUEL: "\u8428\u7F2A\u5C14",
    char_ZERO: "\u6CFD\u7F57",
    obey: "\u670D\u4ECE\u5EA6",
    bondTier: "\u7F81\u7ECA\u7B49\u7EA7",
    defy: "\u6297\u547D",
    wave: "\u6CE2\u6B21",
    line: "\u767D\u5854\u9632\u7EBF",
    pollution: "\u4FB5\u8680",
    disable: "\u5931\u80FD\uFF08\u65E0\u6CD5\u6218\u6597\uFF09",
    obey_OBEY: "\u4F9D\u4EE4",
    obey_DISCOUNT: "\u6253\u6298",
    obey_DEFY: "\u6297\u547D",
    pat_BITE: "\u6495\u54AC",
    pat_MIST: "\u4FB5\u8680\u96FE",
    pat_SHRIEK: "\u5C16\u5578"
  }
};

// content/tides.ts
var TIDES = loadTides(tides_default);
var TIDE_GLOBALS = TIDES.globals;
var TIDE_BOND_TIERS = TIDES.bondTiers;
var TIDE_DEFY_BEHAVIORS = TIDES.defyBehaviors;
var TIDE_SOOTHE_RULES = TIDES.sootheRules;
var TIDE_POLLUTION_RISING = TIDES.pollutionRising;
var TIDE_SENTINEL_META = TIDES.sentinelMeta;
var TIDE_ENCOUNTERS = TIDES.tides;

// editor/model.ts
var PLAYER_STATS = [
  { key: "stamina", label: playerStatLabel("stamina") },
  { key: "sanity", label: playerStatLabel("sanity") },
  { key: "empathy", label: playerStatLabel("empathy") },
  { key: "shielding", label: playerStatLabel("shielding") },
  { key: "merit", label: playerStatLabel("merit") },
  { key: "cleanliness", label: playerStatLabel("cleanliness") },
  { key: "day", label: playerStatLabel("day") }
];
var CHAR_STATS = [
  { key: "craving", label: charStatLabel("craving") },
  { key: "paranoia", label: charStatLabel("paranoia") },
  { key: "brutality", label: charStatLabel("brutality") },
  { key: "pollution", label: charStatLabel("pollution") },
  { key: "shielding", label: charStatLabel("shielding") }
];
var DEFAULT_CHARACTER_LIST = CHARACTER_ROSTER.map((c) => ({ id: c.id, name: c.name }));
var DEFAULT_LOCATION_LIST = LOCATIONS.map((l) => ({ id: l.id, name: l.name }));
var actionListOf = (locations) => locations.flatMap((l) => l.actions.map((a) => ({ id: a.id, label: a.label, locationName: l.name })));
var DEFAULT_ACTION_LIST = actionListOf(LOCATIONS);
var isPlainObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var toJson = (value) => {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("\u65E0\u6CD5\u5BFC\u51FA JSON\uFF1A\u9876\u5C42\u6570\u636E\u5FC5\u987B\u662F\u5BF9\u8C61\u6216\u6570\u7EC4");
  }
  const json = JSON.stringify(value, null, 2);
  if (json === void 0) throw new TypeError("\u65E0\u6CD5\u5BFC\u51FA JSON\uFF1A\u6570\u636E\u4E0D\u53EF\u5E8F\u5217\u5316");
  return json + "\n";
};
var docToDataFiles = (doc) => [
  { key: "events", path: "data/events.json", name: "events.json", json: toJson(doc.events) },
  { key: "unlocks", path: "data/unlocks.json", name: "unlocks.json", json: toJson(doc.unlocks) },
  { key: "characters", path: "data/characters.json", name: "characters.json", json: toJson(doc.characters) },
  { key: "locations", path: "data/locations.json", name: "locations.json", json: toJson(doc.locations) },
  { key: "calendar", path: "data/calendar.json", name: "calendar.json", json: toJson(doc.calendar) },
  { key: "combats", path: "data/combats.json", name: "combats.json", json: toJson(doc.combats) },
  { key: "labels", path: "data/labels.json", name: "labels.json", json: toJson(doc.labels) },
  { key: "chats", path: "data/chats.json", name: "chats.json", json: toJson(doc.chats) },
  { key: "tides", path: "data/tides.json", name: "tides.json", json: toJson(doc.tides) }
];
var fillLabels = (raw) => {
  const l = isPlainObj(raw) ? raw : {};
  return {
    ...l,
    version: typeof l.version === "number" ? l.version : LABELS.version,
    // 两个分区各自兜底：老版本没有 labels 时整块补；手删了某一分区时也只补那一块
    player: isPlainObj(l.player) ? l.player : LABELS.player,
    characters: isPlainObj(l.characters) ? l.characters : LABELS.characters
  };
};
var fillChats = (raw) => {
  const c = isPlainObj(raw) ? raw : {};
  return {
    ...c,
    version: typeof c.version === "number" ? c.version : CHATS.version,
    chats: isPlainObj(c.chats) ? c.chats : CHATS.chats
  };
};
var fillDoc = (doc) => {
  const d = doc;
  return {
    ...doc,
    calendar: isPlainObj(d?.calendar) ? d.calendar : CALENDAR,
    combats: isPlainObj(d?.combats) ? d.combats : COMBATS,
    labels: fillLabels(d?.labels),
    chats: fillChats(d?.chats),
    // 虫潮战（第 9 个数据文件）：老草稿没有 tides 键，整块补内置快照。
    // 漏这条 = 老草稿保存报「tides: 整体不是对象」，tsc/npm test 全绿抓不到（D-03）。
    tides: isPlainObj(d?.tides) ? d.tides : TIDES
  };
};
var validateDoc = (doc) => {
  const issues = [];
  const ids = /* @__PURE__ */ new Set();
  const charIds = new Set(doc.characters.map((c) => c.id));
  const locIds = new Set(doc.locations.map((l) => l.id));
  const actionIds = new Set(doc.locations.flatMap((l) => l.actions.map((a) => a.id)));
  for (const ev of doc.events) {
    if (!ev.id.trim()) issues.push({ level: "error", text: `\u5B58\u5728 ID \u4E3A\u7A7A\u7684\u4E8B\u4EF6\uFF08${ev.title || "\u672A\u547D\u540D"}\uFF09` });
    if (ids.has(ev.id)) issues.push({ level: "error", text: `\u4E8B\u4EF6 ID \u91CD\u590D\uFF1A${ev.id}`, eventId: ev.id });
    ids.add(ev.id);
  }
  for (const ev of doc.events) {
    if (ev.choices.length === 0) {
      issues.push({ level: "error", text: `\u3010${ev.title}\u3011\u6CA1\u6709\u4EFB\u4F55\u9009\u9879\uFF0C\u73A9\u5BB6\u4F1A\u5361\u5728\u5F39\u7A97\u91CC`, eventId: ev.id });
    }
    ev.choices.forEach((c, i) => {
      if (!c.text.trim()) issues.push({ level: "warn", text: `\u3010${ev.title}\u3011\u9009\u9879 ${i + 1} \u6587\u672C\u4E3A\u7A7A`, eventId: ev.id });
      if (c.nextEventId && !ids.has(c.nextEventId)) {
        issues.push({ level: "error", text: `\u3010${ev.title}\u3011\u9009\u9879 ${i + 1} \u6307\u5411\u4E86\u4E0D\u5B58\u5728\u7684\u4E8B\u4EF6\uFF1A${c.nextEventId}`, eventId: ev.id });
      }
    });
    if (ev.trigger.type === "ACTION" && !actionIds.has(ev.trigger.actionId)) {
      issues.push({ level: "warn", text: `\u3010${ev.title}\u3011\u7ED1\u5B9A\u7684\u884C\u52A8\u300C${ev.trigger.actionId}\u300D\u5728\u5F53\u524D\u5730\u56FE\u6570\u636E\u4E2D\u4E0D\u5B58\u5728`, eventId: ev.id });
    }
    if (ev.trigger.type === "ENTER" && !locIds.has(ev.trigger.locationId)) {
      issues.push({ level: "warn", text: `\u3010${ev.title}\u3011\u7ED1\u5B9A\u7684\u5730\u70B9\u5728\u5F53\u524D\u5730\u56FE\u6570\u636E\u4E2D\u4E0D\u5B58\u5728`, eventId: ev.id });
    }
    if (ev.characterId !== "NONE" /* NONE */ && !charIds.has(ev.characterId)) {
      issues.push({ level: "warn", text: `\u3010${ev.title}\u3011\u5173\u8054\u7684\u89D2\u8272\u300C${ev.characterId}\u300D\u5DF2\u88AB\u5220\u9664`, eventId: ev.id });
    }
    if ((ev.once ?? true) === false) {
      const changesCondition = ev.choices.some((c) => c.setFlags && Object.keys(c.setFlags).length > 0 || c.effects && c.effects.length > 0);
      if (!changesCondition) {
        issues.push({ level: "warn", text: `\u3010${ev.title}\u3011once=false \u4F46\u9009\u9879\u4E0D\u6539\u53D8\u4EFB\u4F55\u6570\u503C/flag\uFF0C\u53EF\u80FD\u65E0\u9650\u5F39\u7A97`, eventId: ev.id });
      }
    }
  }
  const eventIds = new Set(doc.events.map((e) => e.id));
  const combatIds = /* @__PURE__ */ new Set();
  for (const ec of doc.combats.encounters) {
    const at = `\u3010${ec.title || ec.id}\u3011`;
    if (!ec.id.trim()) issues.push({ level: "error", text: `\u5B58\u5728 ID \u4E3A\u7A7A\u7684\u6218\u6597\u906D\u9047\uFF08${ec.title || "\u672A\u547D\u540D"}\uFF09` });
    if (combatIds.has(ec.id)) issues.push({ level: "error", text: `\u6218\u6597\u906D\u9047 ID \u91CD\u590D\uFF1A${ec.id}` });
    combatIds.add(ec.id);
    if (!charIds.has(ec.characterId)) {
      issues.push({ level: "error", text: `${at} \u5173\u8054\u7684\u89D2\u8272\u300C${ec.characterId}\u300D\u5DF2\u88AB\u5220\u9664` });
    }
    if (!locIds.has(ec.entry.locationId)) {
      issues.push({ level: "warn", text: `${at} \u89E6\u53D1\u5730\u70B9\u300C${ec.entry.locationId}\u300D\u5728\u5F53\u524D\u5730\u56FE\u6570\u636E\u4E2D\u4E0D\u5B58\u5728` });
    }
    const successLine = doc.combats.globals.successLine;
    if (typeof successLine === "number" && ec.entry.minPollution <= successLine) {
      issues.push({
        level: "error",
        text: `${at} \u89E6\u53D1\u4FB5\u8680\u5EA6 ${ec.entry.minPollution} \u4E0D\u9AD8\u4E8E\u80DC\u5229\u7EBF ${successLine} \u2014\u2014 \u8FDB\u573A\u90A3\u4E00\u77AC\u95F4\u5C31\u5DF2\u6EE1\u8DB3\u80DC\u5229\u6761\u4EF6\uFF0C\u4F1A\u51FA\u73B0\u96F6\u56DE\u5408\u6218\u6597`
      });
    }
    for (const block of ["onWin", "onLoseSanity", "onLoseTimeout", "onRetreat"]) {
      const r = ec.rewards[block];
      if (!r) continue;
      if (r.nextEventId && !eventIds.has(r.nextEventId)) {
        issues.push({ level: "error", text: `${at} \u7ED3\u7B97\u5757 ${block} \u6307\u5411\u4E86\u4E0D\u5B58\u5728\u7684\u540E\u7EED\u4E8B\u4EF6\uFF1A${r.nextEventId}` });
      }
    }
  }
  for (const ev of doc.events) {
    ev.choices.forEach((c, i) => {
      const cid = c.startCombatId;
      if (typeof cid !== "string" || !cid.trim()) return;
      if (!combatIds.has(cid)) {
        issues.push({
          level: "error",
          text: `\u3010${ev.title}\u3011\u9009\u9879 ${i + 1} \u6302\u8F7D\u7684\u6218\u6597\u300C${cid}\u300D\u4E0D\u5B58\u5728\u4E8E combats.json \u2014\u2014 \u70B9\u4E86\u4E4B\u540E\u6CA1\u6709\u6218\u6597\u53EF\u8FDB`,
          eventId: ev.id
        });
      }
    });
  }
  const tideIds = new Set((doc.tides?.tides ?? []).map((t) => String(t.id)));
  for (const ev of doc.events) {
    ev.choices.forEach((c, i) => {
      const tid = c.startTideId;
      if (typeof tid !== "string" || !tid.trim()) return;
      if (!tideIds.has(tid)) {
        issues.push({
          level: "error",
          text: `\u3010${ev.title}\u3011\u9009\u9879 ${i + 1} \u6302\u8F7D\u7684\u866B\u6F6E\u300C${tid}\u300D\u4E0D\u5B58\u5728\u4E8E tides.json \u2014\u2014 \u70B9\u4E86\u4E4B\u540E\u6CA1\u6709\u866B\u6F6E\u53EF\u8FDB`,
          eventId: ev.id
        });
      }
    });
  }
  for (const loc of doc.locations) {
    for (const a of loc.actions ?? []) {
      const tid = a.startTideId;
      if (typeof tid !== "string" || !tid.trim()) continue;
      if (!tideIds.has(tid)) {
        issues.push({
          level: "error",
          text: `\u3010${loc.name}\u3011\u884C\u52A8\u300C${a.label || a.id}\u300D\u6302\u8F7D\u7684\u866B\u6F6E\u300C${tid}\u300D\u4E0D\u5B58\u5728\u4E8E tides.json`
        });
      }
    }
  }
  return issues;
};

// editor/tideForm.ts
var TIDE_GLOBAL_FIELDS = [
  { key: "base", label: "\u670D\u4ECE\u5EA6 BASE", hint: "\u670D\u4ECE\u5EA6\u516C\u5F0F\u7684\u8D77\u70B9", min: 0, max: 100, integer: true },
  { key: "kCraving", label: "\u597D\u611F\u7CFB\u6570", hint: "\u597D\u611F\u5BF9\u670D\u4ECE\u5EA6\u7684\u6743\u91CD", min: 0, max: 2, integer: false, step: 0.05 },
  { key: "kEmpathy", label: "\u758F\u5BFC\u529B\u7CFB\u6570", hint: "\u4F60\u7684\u758F\u5BFC\u529B\u5BF9\u670D\u4ECE\u5EA6\u7684\u6743\u91CD", min: 0, max: 2, integer: false, step: 0.05 },
  { key: "kParanoia", label: "\u56FA\u6267\u7CFB\u6570", hint: "\u56FA\u6267\u5BF9\u670D\u4ECE\u5EA6\u662F\u8D1F\u5411\u6743\u91CD", min: 0, max: 2, integer: false, step: 0.05 },
  { key: "kPollution", label: "\u4FB5\u8680\u7CFB\u6570", hint: "\u4FB5\u8680\u5BF9\u670D\u4ECE\u5EA6\u662F\u8D1F\u5411\u6743\u91CD", min: 0, max: 2, integer: false, step: 0.05 },
  { key: "tierObey", label: "\u4F9D\u4EE4\u9608\u503C", hint: "\u670D\u4ECE\u5EA6 \u2265 \u6B64\u503C \u2192 \u4F9D\u4EE4\uFF1B\u5FC5\u987B\u4E25\u683C\u5927\u4E8E\u6253\u6298\u9608\u503C", min: 1, max: 100, integer: true },
  { key: "tierDiscount", label: "\u6253\u6298\u9608\u503C", hint: "\u670D\u4ECE\u5EA6 \u2265 \u6B64\u503C \u2192 \u6253\u6298\uFF1B\u518D\u4F4E\u5C31\u662F\u6297\u547D", min: 0, max: 99, integer: true },
  { key: "teamSize", label: "\u7F16\u961F\u4F4D\u6570", hint: "\u4E00\u573A\u6700\u591A\u51E0\u540D\u54E8\u5175\u4E0A\u573A", min: 1, max: 6, integer: true },
  { key: "roundLimit", label: "\u56DE\u5408\u4E0A\u9650", hint: "\u8D85\u8FC7\u8FD8\u6CA1\u538B\u56DE\u53BB\u5C31\u5224\u8D85\u65F6", min: 1, max: 50, integer: true },
  { key: "lineInit", label: "\u767D\u5854\u9632\u7EBF\u521D\u503C", hint: "\u5F00\u6218\u65F6\u9632\u7EBF\u7684\u8D77\u59CB\u503C", min: 1, max: 1e3, integer: true },
  { key: "prepWindowDays", label: "\u5907\u6218\u7A97\u53E3\uFF08\u5929\uFF09", hint: "\u5F00\u6218\u524D\u591A\u5C11\u5929\u5185\u53EF\u4EE5\u51C6\u5907", min: 0, max: 30, integer: true },
  { key: "masteryW1", label: "\u589E\u5F3A\u516C\u5F0F W1", hint: "\u653B\u7565\u7A0B\u5EA6\u589E\u5F3A\u9879\u6743\u91CD 1\uFF08masteryOn \u6253\u5F00\u624D\u751F\u6548\uFF09", min: 0, max: 1, integer: false, step: 0.05 },
  { key: "masteryW2", label: "\u589E\u5F3A\u516C\u5F0F W2", hint: "\u653B\u7565\u7A0B\u5EA6\u589E\u5F3A\u9879\u6743\u91CD 2\uFF08masteryOn \u6253\u5F00\u624D\u751F\u6548\uFF09", min: 0, max: 1, integer: false, step: 0.05 }
];
var TIDE_SOOTHE_FIELDS = [
  { key: "sootheWindowRounds", label: "\u7A97\u53E3\u56DE\u5408\u6570", hint: "\u9ED8\u8BA4 4\uFF0C\u786C\u4E0A\u9650 6\uFF1B\u586B >6 \u5F53\u573A\u4EAE\u7EA2\u3001validateTides \u62A5 error \u62E6\u4FDD\u5B58", min: 1, max: 6, integer: true },
  { key: "soothePerRound", label: "\u6BCF\u56DE\u5408\u964D\u5E45", hint: "\u5EFA\u8BAE 8\u201315\uFF1B\u7A97\u53E3\u5185\u6BCF\u56DE\u5408\u5BF9\u76EE\u6807\u4FB5\u8680 \u2212D", min: 1, max: 30, integer: true },
  { key: "sootheStaminaCost", label: "\u4F53\u529B\u6210\u672C", hint: "\u5EFA\u8BAE 6\u201310\uFF1B\u6BCF\u6B21\u758F\u5BFC\u6D88\u8017", min: 0, max: 50, integer: true },
  { key: "sootheObeyBonus", label: "\u670D\u4ECE\u5EA6\u52A0\u6210", hint: "\u5EFA\u8BAE +10/+15\uFF1B\u7A97\u53E3\u671F\u8BE5\u76EE\u6807\u670D\u4ECE\u52A0\u6210\uFF08\u4E0E\u7F81\u7ECA\u65E0\u5173\uFF09", min: 0, max: 50, integer: true }
];
var TIDE_POLLUTION_FIELDS = [
  { key: "biteGain", label: "\u6495\u54AC\u589E\u5E45", hint: "\u5EFA\u8BAE 10\u201318\uFF1BBITE \u5355\u4F53\u4FB5\u8680\u589E\u5E45", min: 1, max: 50, integer: true },
  { key: "mistGain", label: "\u4FB5\u8680\u96FE\u589E\u5E45", hint: "\u5EFA\u8BAE 6\u201312\uFF1BMIST \u5168\u961F\u4FB5\u8680\u589E\u5E45", min: 1, max: 50, integer: true },
  { key: "disableThreshold", label: "\u5931\u80FD\u9608\u503C", hint: "\u5EFA\u8BAE 65\u201385\uFF1B\u4FB5\u8680 \u2265 \u6B64\u503C\u672C\u573A\u5931\u80FD\u3002\u6539\u52A8\u4F1A\u8054\u52A8\u6821\u9A8C\u6559\u7A0B\u8986\u76D6\u503C", min: 0, max: 100, integer: true },
  { key: "pollutionMin", label: "\u4FB5\u8680\u4E0B\u9650", hint: "\u4FB5\u8680\u503C\u4E0B\u754C\uFF08\u901A\u5E38 0\uFF09", min: 0, max: 100, integer: true },
  { key: "pollutionMax", label: "\u4FB5\u8680\u4E0A\u9650", hint: "\u4FB5\u8680\u503C\u4E0A\u754C\uFF08\u901A\u5E38 100\uFF09\uFF0C\u5FC5\u987B\u5927\u4E8E\u4E0B\u9650", min: 1, max: 100, integer: true }
];
var TIDE_BOND_FIELDS = [
  { key: "minCraving", label: "\u597D\u611F\u4E0B\u9650", hint: "\u597D\u611F \u2265 \u6B64\u503C\u8FDB\u5165\u672C\u6863", min: 0, max: 100, integer: true },
  { key: "strengthScale", label: "\u5F3A\u5EA6\u7CFB\u6570", hint: "\u672C\u6863\u4E0A\u573A\u5F3A\u5EA6\u500D\u7387\uFF0C\u5982 0.7 / 1.15", min: 0, max: 3, integer: false, step: 0.05 }
];
var TIDE_STRENGTH_FIELDS = [
  { key: "waveCount", label: "\u6CE2\u6570", hint: "\u672C\u573A\u5171\u51E0\u6CE2\uFF1B\u4E0E\u4E0B\u65B9 waves[] \u6761\u6570\u4E0D\u4E00\u81F4\u4F1A warn", min: 1, max: 30, integer: true },
  { key: "durabilityPerWave", label: "\u6BCF\u6CE2\u8010\u4E45", hint: "\u5355\u6CE2\u57FA\u7840\u8010\u4E45\uFF1B\u9010\u6CE2\u8FD8\u80FD\u518D\u8986\u5199", min: 1, max: 999, integer: true },
  { key: "attackScale", label: "\u653B\u51FB\u7CFB\u6570", hint: "\u672C\u573A\u866B\u6F6E\u4FB5\u8680\u589E\u5E45\u603B\u500D\u7387\uFF0C\u5982 1 / 1.2", min: 0.1, max: 5, integer: false, step: 0.05 }
];
var TIDE_ELIGIBILITY_FIELDS = [
  { key: "minCraving", label: "\u597D\u611F\u4E0B\u9650", hint: "\u597D\u611F\u4F4E\u4E8E\u6B64\u503C \u2192 \u4E0D\u53EF\u4E0A\u573A\uFF08CRAVING_TOO_LOW\uFF09", min: 0, max: 100, integer: true },
  { key: "maxPollution", label: "\u4FB5\u8680\u4E0A\u9650", hint: "\u4FB5\u8680\u9AD8\u4E8E\u6B64\u503C \u2192 \u4E0D\u53EF\u4E0A\u573A\uFF08POLLUTION_TOO_HIGH\uFF09", min: 0, max: 100, integer: true },
  { key: "maxParanoia", label: "\u56FA\u6267\u4E0A\u9650", hint: "\u56FA\u6267\u9AD8\u4E8E\u6B64\u503C \u2192 \u4E0D\u53EF\u4E0A\u573A\uFF08PARANOIA_TOO_HIGH\uFF09", min: 0, max: 100, integer: true }
];
var TIDE_COMMANDS2 = ["STRIKE", "GUARD", "SOOTHE", "RETREAT"];
var TIDE_PATTERNS2 = ["BITE", "MIST", "SHRIEK"];
var TIDE_POSITIONS2 = ["FRONT", "MID", "REAR"];
var TIDE_DEFY_KINDS2 = ["WASTE", "SELF_POLLUTION", "FRIENDLY_FIRE"];
var TIDE_REWARD_BLOCKS2 = ["onWin", "onLoseSanity", "onLoseLine", "onLoseTimeout", "onRetreat"];
var TIDE_CHAR_STAT_OPTIONS = [
  { value: "craving", label: "\u597D\u611F" },
  { value: "paranoia", label: "\u56FA\u6267" },
  { value: "brutality", label: "\u623E\u6C14" }
];
var TIDE_PLAYER_STAT_OPTIONS = [
  { value: "sanity", label: "\u7406\u667A" },
  { value: "empathy", label: "\u758F\u5BFC\u529B" },
  { value: "shielding", label: "\u5C4F\u969C" },
  { value: "merit", label: "\u540D\u671B" },
  { value: "stamina", label: "\u4F53\u529B" }
];
var TIDE_TUTORIAL_STAT_OPTIONS = TIDE_CHAR_STAT_OPTIONS;
var isObj2 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var readNum = (raw, meta) => {
  const text = (raw ?? "").trim();
  if (text === "") return null;
  const n = Number(text);
  if (!Number.isFinite(n)) return null;
  const v = meta?.integer === false ? Math.round(n * 100) / 100 : Math.round(n);
  return meta ? Math.min(meta.max, Math.max(meta.min, v)) : v;
};
var patchTideAt = (data2, tideId, fn) => ({
  ...data2,
  tides: (data2.tides ?? []).map((t) => t.id === tideId ? fn(t) : t)
});
var patchRecord = (map, key, fn) => {
  const out = { ...isObj2(map) ? map : {} };
  const next = fn(out[key]);
  if (next === void 0) delete out[key];
  else out[key] = next;
  return out;
};
var defaultMeta = () => ({ position: "MID", tags: [], availableAtStart: true });
var defaultTutorialSetup = (data2) => {
  const roster = Object.entries(data2.sentinelMeta ?? {}).filter(([, m]) => m?.availableAtStart !== false).slice(0, Math.max(1, Math.round(data2.globals?.teamSize ?? 3))).map(([id]) => id);
  return { forcedRoster: roster, guaranteedWin: true, teachingTiers: 3 };
};
var emptyRewardBlock = () => ({
  perSentinelChanges: {},
  playerChanges: [],
  lineDelta: 0,
  setFlags: {},
  nextEventId: null,
  timeCost: 0
});
var clone = (v) => JSON.parse(JSON.stringify(v));
var pruneTutorialOverride = (ov) => {
  if (!isObj2(ov)) return void 0;
  const out = { ...ov };
  if (out.statOverrides && Object.keys(out.statOverrides).length === 0) delete out.statOverrides;
  return Object.keys(out).length === 0 ? void 0 : out;
};
var setActionStartTideId = (loc, actionId, tideId) => {
  const raw = (tideId ?? "").trim();
  return {
    ...loc,
    actions: (loc.actions ?? []).map((a) => {
      if (a.id !== actionId) return a;
      const out = { ...a };
      if (raw === "") delete out.startTideId;
      else out.startTideId = raw;
      return out;
    })
  };
};
var patchTideGlobal = (data2, key, raw) => {
  const meta = TIDE_GLOBAL_FIELDS.find((f) => f.key === key);
  const v = readNum(raw, meta);
  if (v === null) return data2;
  return { ...data2, globals: { ...data2.globals ?? {}, [key]: v } };
};
var setTideGlobalFlag = (data2, key, value) => ({
  ...data2,
  globals: { ...data2.globals ?? {}, [key]: value }
});
var patchBondTier = (data2, index, p) => ({
  ...data2,
  bondTiers: (data2.bondTiers ?? []).map((t, i) => i === index ? { ...t, ...p } : t)
});
var addBondTier = (data2) => {
  const last = (data2.bondTiers ?? [])[data2.bondTiers.length - 1];
  const fresh = {
    minCraving: Math.min(100, Math.round((last?.minCraving ?? 0) + 10)),
    label: "\u65B0\u5206\u6863",
    strengthScale: last?.strengthScale ?? 1
  };
  return { ...data2, bondTiers: [...data2.bondTiers ?? [], fresh] };
};
var removeBondTier = (data2, index) => ({
  ...data2,
  bondTiers: (data2.bondTiers ?? []).filter((_, i) => i !== index)
});
var patchDefy = (data2, key, p) => ({
  ...data2,
  defyBehaviors: patchRecord(data2.defyBehaviors, key, (old) => ({ ...old ?? { kind: "WASTE", changes: [], log: "" }, ...p }))
});
var patchDefyChange = (data2, key, index, p) => ({
  ...data2,
  defyBehaviors: patchRecord(data2.defyBehaviors, key, (old) => {
    const changes = [...old?.changes ?? []];
    if (!changes[index]) return old;
    changes[index] = { ...changes[index], ...p };
    return { ...old, changes };
  })
});
var addDefyChange = (data2, key) => ({
  ...data2,
  defyBehaviors: patchRecord(data2.defyBehaviors, key, (old) => ({
    ...old ?? { kind: "WASTE", log: "" },
    changes: [...old?.changes ?? [], { target: "PLAYER", stat: "sanity", value: -1 }]
  }))
});
var removeDefyChange = (data2, key, index) => ({
  ...data2,
  defyBehaviors: patchRecord(data2.defyBehaviors, key, (old) => ({
    ...old,
    changes: (old?.changes ?? []).filter((_, i) => i !== index)
  }))
});
var patchSootheRule = (data2, key, raw) => {
  const base = TIDE_SOOTHE_FIELDS.find((f) => f.key === key);
  const meta = key === "sootheWindowRounds" && base ? { ...base, max: 99 } : base;
  const v = readNum(raw, meta);
  if (v === null) return data2;
  return { ...data2, sootheRules: { ...data2.sootheRules ?? {}, [key]: v } };
};
var patchPollutionRule = (data2, key, raw) => {
  const meta = TIDE_POLLUTION_FIELDS.find((f) => f.key === key);
  const v = readNum(raw, meta);
  if (v === null) return data2;
  return { ...data2, pollutionRising: { ...data2.pollutionRising ?? {}, [key]: v } };
};
var setSootheOverride = (data2, tideId, key, raw) => {
  const base = TIDE_SOOTHE_FIELDS.find((f) => f.key === key);
  const meta = key === "sootheWindowRounds" && base ? { ...base, max: 99 } : base;
  const v = readNum(raw, meta);
  return patchTideAt(data2, tideId, (t) => {
    const next = patchRecord(t.sootheRulesOverride, key, () => v === null ? void 0 : v);
    return { ...t, sootheRulesOverride: Object.keys(next).length ? next : void 0 };
  });
};
var setPollutionOverride = (data2, tideId, key, raw) => {
  const meta = TIDE_POLLUTION_FIELDS.find((f) => f.key === key);
  const v = readNum(raw, meta);
  return patchTideAt(data2, tideId, (t) => {
    const next = patchRecord(t.pollutionRisingOverride, key, () => v === null ? void 0 : v);
    return { ...t, pollutionRisingOverride: Object.keys(next).length ? next : void 0 };
  });
};
var effectiveDisableThreshold = (data2, tide) => {
  const ov = tide.pollutionRisingOverride?.disableThreshold;
  return typeof ov === "number" ? ov : data2.pollutionRising?.disableThreshold ?? 0;
};
var tutorialThresholdProblemsOf = (data2) => {
  const out = [];
  for (const t of data2.tides ?? []) {
    const threshold = effectiveDisableThreshold(data2, t);
    for (const [cid, ov] of Object.entries(t.tutorialOverrides ?? {})) {
      if (ov?.sootheTeachingTarget !== true) continue;
      const p = ov.pollutionOverride;
      if (typeof p !== "number" || p < threshold) {
        out.push(`\u3010${t.title || t.id}\u3011\u89D2\u8272 ${cid} \u6807\u4E86\u758F\u5BFC\u6559\u5B66\u76EE\u6807\uFF0C\u4F46\u6559\u7A0B\u4FB5\u8680\u8986\u76D6\u503C ${String(p)} < \u5931\u80FD\u9608\u503C ${threshold}\u2014\u2014\u5F00\u5C40\u4E0D\u4F1A\u5931\u80FD\uFF0C\u6559\u7A0B\u6F14\u4E0D\u51FA\u758F\u5BFC`);
      }
    }
  }
  return out;
};
var TIDE_FORM_FIELDS = [
  { key: "outputScale", label: "\u8F93\u51FA\u7CFB\u6570", hint: "\u5168\u961F\u4F24\u5BB3\u500D\u7387\uFF0C\u5982\u5F3A\u653B 1.2 / \u5B88\u62A4 0.6", min: 0.1, max: 3, integer: false, step: 0.05 },
  { key: "outputRoleBonus", label: "\u8F93\u51FA\u4F4D\u52A0\u6210", hint: "\u8F93\u51FA\u4F4D\u5728\u672C\u9635\u7684\u989D\u5916\u500D\u7387\uFF0C\u5982\u5F3A\u653B 1.2\u3001\u5176\u4F59 1.0", min: 0.5, max: 2, integer: false, step: 0.05 },
  { key: "lineDamageScale", label: "\u627F\u4F24\u7CFB\u6570", hint: "\u9632\u7EBF\u88AB\u866B\u6F6E\u5543\u54AC\u7684\u500D\u7387\uFF0C\u5B88\u62A4 0.6 / \u5F3A\u653B 1.1", min: 0.1, max: 2, integer: false, step: 0.05 },
  { key: "sanityScale", label: "\u7406\u667A\u51B2\u51FB\u7CFB\u6570", hint: "\u5C16\u5578(SHRIEK)\u5BF9\u5168\u961F\u7406\u667A\u7684\u500D\u7387\uFF0C\u5B88\u62A4 0.7", min: 0.1, max: 2, integer: false, step: 0.05 },
  { key: "pollutionScale", label: "\u4FB5\u8680\u589E\u5E45\u7CFB\u6570", hint: "\u6495\u54AC/\u4FB5\u8680\u96FE\u7684\u500D\u7387\uFF0C\u6E38\u730E 0.6", min: 0.1, max: 2, integer: false, step: 0.05 },
  { key: "defyDrag", label: "\u6297\u547D\u62D6\u7D2F", hint: "\u672C\u9635\u6709\u4EBA\u6297\u547D\u65F6\u5168\u9635\u4F24\u5BB3 \xD7\u6B64\u503C\uFF08\u5F3A\u653B 0.8 / \u6E38\u730E 1.0=\u4E0D\u62D6\u7D2F\uFF09", min: 0.5, max: 1, integer: false, step: 0.05 },
  { key: "defySanityScale", label: "\u6297\u547D\u7406\u667A\u7CFB\u6570", hint: "\u6709\u4EBA\u6297\u547D\u65F6\u7406\u667A\u51B2\u51FB \xD7\u6B64\u503C\uFF08\u5B88\u62A4 0.8\uFF0C\u51CF\u4F24\u5931\u6548\u534A\u7A0B\uFF09", min: 0.5, max: 1, integer: false, step: 0.05 },
  { key: "holdPollutionScale", label: "\u4E13\u5B88\u4FB5\u8680\u7CFB\u6570", hint: "\u4E0B\u4E13\u5B88(HOLD)\u8005\u672C\u56DE\u5408\u4FB5\u8680\u589E\u5E45 \xD70.5", min: 0.1, max: 1, integer: false, step: 0.05 }
];
var TIDE_ROLE_FIELDS = [
  { key: "outputRoleMinBrutality", label: "\u8F93\u51FA\u4F4D\xB7\u623E\u6C14\u4E0B\u9650", hint: "\u623E\u6C14 \u2265 \u6B64\u503C \u2192 \u8F93\u51FA\u4F4D\uFF08\u5EFA\u8BAE 60\uFF09", min: 0, max: 100, integer: true },
  { key: "guardRoleMaxPollution", label: "\u62A4\u5854\u4F4D\xB7\u4FB5\u8680\u4E0A\u9650", hint: "\u4FB5\u8680 \u2264 \u6B64\u503C \u2192 \u62A4\u5854\u4F4D\u5019\u9009\uFF08\u5EFA\u8BAE 40\uFF09", min: 0, max: 100, integer: true },
  { key: "guardRoleMaxParanoia", label: "\u62A4\u5854\u4F4D\xB7\u56FA\u6267\u4E0A\u9650", hint: "\u4E14\u56FA\u6267 \u2264 \u6B64\u503C\uFF08\u5EFA\u8BAE 70\uFF09", min: 0, max: 100, integer: true },
  { key: "synergyMinCraving", label: "\u534F\u540C\u4F4D\xB7\u597D\u611F\u4E0B\u9650", hint: "\u5168\u961F\u6700\u9AD8\u597D\u611F\u4E14 \u2265 \u6B64\u503C \u2192 \u534F\u540C\u4F4D\uFF08\u5EFA\u8BAE 50\uFF09", min: 0, max: 100, integer: true }
];
var TIDE_SYNERGY_FIELDS = [
  { key: "pincerScale", label: "\u5939\u51FB\u500D\u7387", hint: "\u4E24\u540D\u8F93\u51FA\u4F4D\u4F24\u5BB3\u5408\u8BA1 \xD7\u6B64\u503C\uFF08\u5EFA\u8BAE 1.3\uFF09", min: 1, max: 2, integer: false, step: 0.05 },
  { key: "pincerSynergyBonus", label: "\u5939\u51FB\xB7\u534F\u540C\u4F4D\u52A0\u6210", hint: "\u534F\u540C\u4F4D\u5728\u573A\u53D1\u52A8\u5939\u51FB\uFF0C\u5168\u961F\u8F93\u51FA\u518D +N\uFF08\u5EFA\u8BAE 0.05\uFF09", min: 0, max: 0.5, integer: false, step: 0.01 },
  { key: "doubleSootheMaxTargets", label: "\u53CC\u5BFC\u76EE\u6807\u6570", hint: "\u53CC\u5BFC\u53EF\u540C\u65F6\u758F\u5BFC\u7684\u76EE\u6807\u6570\uFF082\uFF09\uFF0C\u4F53\u529B\u6210\u672C\u81EA\u7136 \xD72", min: 1, max: 4, integer: true },
  { key: "rotatePollutionScale", label: "\u4EA4\u66FF\u63A9\u62A4\u7CFB\u6570", hint: "\u884C\u52A8\u8005\u672C\u56DE\u5408\u4FB5\u8680\u589E\u5E45 \xD70.7", min: 0.3, max: 1, integer: false, step: 0.05 },
  { key: "steadyReduce", label: "\u5168\u9635\u7A33\u538B\u51CF\u4F24", hint: "\u5B88\u62A4\u9635\u4E13\u5C5E\uFF1A\u7406\u667A\u51CF\u514D\u518D +N\uFF08\u5EFA\u8BAE 0.10\uFF09", min: 0, max: 0.5, integer: false, step: 0.01 },
  { key: "steadyGuardBonus", label: "\u7A33\u538B\xB7\u62A4\u5854\u4F4D\u52A0\u6210", hint: "\u534F\u540C\u4F4D\u5728\u5B88\u62A4\u9635\u53D1\u52A8\u7A33\u538B\uFF1A\u62A4\u5854\u4F4D\u51CF\u4F24\u518D +N\uFF08\u5EFA\u8BAE 0.03\uFF09", min: 0, max: 0.2, integer: false, step: 0.01 },
  { key: "soloLineHit", label: "\u5355\u54E8\u5175\u5931\u80FD\u51B2\u51FB", hint: "roster \u53EA\u5269 1 \u4EBA\u4E14\u5931\u80FD \u2192 \u9632\u7EBF\u76F4\u63A5 \u2212N\uFF08\u5EFA\u8BAE 10\uFF09", min: 0, max: 50, integer: true }
];
var TIDE_HP_FIELDS = [
  { key: "perUnit", label: "\u5355\u866B\u8010\u4E45\u6298\u7B97", hint: "\u5269\u4F59\u866B\u91CF = ceil(\u603B\u5269\u4F59\u8010\u4E45 \xF7 \u6B64\u503C)", min: 1, max: 50, integer: true }
];
var TIDE_HP_MODES = ["AGGREGATE", "WAVE_LOCAL"];
var patchLogConfig = (data2, p) => ({
  ...data2,
  logConfig: { ...data2.logConfig ?? { logEvents: [], floatEvents: [], logLineMaxLength: 60 }, ...p }
});
var patchHpMode = (data2, mode) => ({ ...data2, hpConfig: { ...data2.hpConfig ?? { presentationMode: "AGGREGATE", perUnit: 5, waveBannerTemplate: "" }, presentationMode: mode } });
var patchHpTemplate = (data2, template) => ({
  ...data2,
  hpConfig: { ...data2.hpConfig ?? { presentationMode: "AGGREGATE", perUnit: 5, waveBannerTemplate: "" }, waveBannerTemplate: template }
});
var patchForm = (data2, formId, p) => ({
  ...data2,
  forms: (data2.forms ?? []).map((f) => f.formId === formId ? { ...f, ...p } : f)
});
var setFormUnlocked = (data2, formId, value) => patchForm(data2, formId, { tutorialUnlocked: value });
var patchRoleThreshold = (data2, key, raw) => {
  const meta = TIDE_ROLE_FIELDS.find((f) => f.key === key);
  const v = readNum(raw, meta);
  if (v === null) return data2;
  return { ...data2, roleThresholds: { ...data2.roleThresholds ?? {}, [key]: v } };
};
var patchSynergy = (data2, key, raw) => {
  const meta = TIDE_SYNERGY_FIELDS.find((f) => f.key === key);
  const v = readNum(raw, meta);
  if (v === null) return data2;
  return { ...data2, synergy: { ...data2.synergy ?? {}, [key]: v } };
};
var patchHpPerUnit = (data2, raw) => {
  const v = readNum(raw, TIDE_HP_FIELDS[0]);
  if (v === null) return data2;
  return { ...data2, hpConfig: { ...data2.hpConfig ?? { presentationMode: "AGGREGATE", perUnit: 5, waveBannerTemplate: "" }, perUnit: v } };
};
var setTideLabel = (data2, key, value) => {
  const k = (key ?? "").trim();
  if (!k || !value.trim()) return data2;
  return { ...data2, labels: { ...data2.labels ?? {}, [k]: value } };
};
var addTide = (data2) => {
  const used = new Set((data2.tides ?? []).map((t) => t.id));
  let id = "tide_new";
  let n = 2;
  while (used.has(id)) id = `tide_new_${n++}`;
  const src = (data2.tides ?? [])[0];
  const fresh = src ? {
    ...clone(src),
    id,
    title: "\u65B0\u866B\u6F6E",
    tutorial: false,
    isMain: false,
    minDay: 30,
    eligibilityOverrides: {},
    tutorialOverrides: {},
    sootheRulesOverride: void 0,
    pollutionRisingOverride: void 0,
    tutorialSetup: void 0,
    waves: [],
    tutorialSteps: []
  } : {
    id,
    title: "\u65B0\u866B\u6F6E",
    tutorial: false,
    isMain: false,
    minDay: 30,
    startNarrative: "",
    strength: { waveCount: 1, durabilityPerWave: 40, attackScale: 1 },
    eligibility: { minCraving: 0, maxPollution: 100, maxParanoia: 100 },
    eligibilityOverrides: {},
    tutorialOverrides: {},
    waves: [],
    rewards: {
      onWin: emptyRewardBlock(),
      onLoseSanity: emptyRewardBlock(),
      onLoseLine: emptyRewardBlock(),
      onLoseTimeout: emptyRewardBlock(),
      onRetreat: emptyRewardBlock()
    },
    tutorialSteps: []
  };
  return { ...data2, tides: [...data2.tides ?? [], fresh] };
};
var duplicateTide = (data2, tideId) => {
  const list = data2.tides ?? [];
  const src = list.find((t) => t.id === tideId);
  if (!src) return data2;
  let id = `${src.id}_copy`;
  let n = 2;
  const used = new Set(list.map((t) => t.id));
  while (used.has(id)) id = `${src.id}_copy${n++}`;
  const copy = { ...clone(src), id, title: `${src.title}\uFF08\u526F\u672C\uFF09`, tutorial: false, tutorialSetup: void 0 };
  const at = list.findIndex((t) => t.id === tideId);
  return { ...data2, tides: [...list.slice(0, at + 1), copy, ...list.slice(at + 1)] };
};
var removeTide = (data2, tideId) => ({
  ...data2,
  tides: (data2.tides ?? []).filter((t) => t.id !== tideId)
});
var patchTideMeta = (data2, tideId, p) => patchTideAt(data2, tideId, (t) => {
  const next = { ...t, ...p };
  if (p.tutorial === true && !next.tutorialSetup) next.tutorialSetup = defaultTutorialSetup(data2);
  return next;
});
var patchStrengthField = (data2, tideId, key, raw) => {
  const meta = TIDE_STRENGTH_FIELDS.find((f) => f.key === key);
  const v = readNum(raw, meta);
  if (v === null) return data2;
  return patchTideAt(data2, tideId, (t) => ({
    ...t,
    strength: { ...t.strength ?? {}, [key]: v }
  }));
};
var patchEligibilityField = (data2, tideId, key, raw) => {
  const meta = TIDE_ELIGIBILITY_FIELDS.find((f) => f.key === key);
  const v = readNum(raw, meta);
  if (v === null) return data2;
  return patchTideAt(data2, tideId, (t) => ({
    ...t,
    eligibility: { ...t.eligibility ?? {}, [key]: v }
  }));
};
var setEligibilityOverride = (data2, tideId, charId, key, raw) => {
  const meta = TIDE_ELIGIBILITY_FIELDS.find((f) => f.key === key);
  const v = readNum(raw, meta);
  const cid = (charId ?? "").trim();
  if (!cid) return data2;
  return patchTideAt(data2, tideId, (t) => ({
    ...t,
    eligibilityOverrides: patchRecord(t.eligibilityOverrides, cid, (old) => {
      const next = { ...old ?? {} };
      if (v === null) delete next[key];
      else next[key] = v;
      return Object.keys(next).length ? next : void 0;
    })
  }));
};
var removeEligibilityOverride = (data2, tideId, charId) => patchTideAt(data2, tideId, (t) => ({
  ...t,
  eligibilityOverrides: patchRecord(t.eligibilityOverrides, charId, () => void 0)
}));
var addWave = (data2, tideId) => patchTideAt(data2, tideId, (t) => {
  const maxIndex = (t.waves ?? []).reduce((m, w) => Math.max(m, Number(w.index) || 0), 0);
  return {
    ...t,
    waves: [...t.waves ?? [], {
      index: maxIndex + 1,
      durability: t.strength?.durabilityPerWave ?? 40,
      pattern: "BITE",
      scale: t.strength?.attackScale ?? 1,
      announce: ""
    }]
  };
});
var patchWave = (data2, tideId, index, p) => patchTideAt(data2, tideId, (t) => ({
  ...t,
  waves: (t.waves ?? []).map((w, i) => i === index ? { ...w, ...p } : w)
}));
var removeWave = (data2, tideId, index) => patchTideAt(data2, tideId, (t) => ({ ...t, waves: (t.waves ?? []).filter((_, i) => i !== index) }));
var setTutorialOverride = (data2, tideId, charId, p) => {
  const cid = (charId ?? "").trim();
  if (!cid) return data2;
  return patchTideAt(data2, tideId, (t) => ({
    ...t,
    tutorialOverrides: patchRecord(t.tutorialOverrides, cid, (old) => {
      const next = { ...old ?? {} };
      for (const [k, v] of Object.entries(p)) {
        const val = v;
        if (val === void 0 || val === "") delete next[k];
        else next[k] = val;
      }
      return pruneTutorialOverride(next);
    })
  }));
};
var setTutorialStatOverride = (data2, tideId, charId, stat, raw) => {
  if (!TIDE_TUTORIAL_STAT_OPTIONS.some((o) => o.value === stat)) return data2;
  const v = readNum(raw);
  return patchTideAt(data2, tideId, (t) => ({
    ...t,
    tutorialOverrides: patchRecord(t.tutorialOverrides, charId, (old) => {
      const next = { ...old ?? {}, statOverrides: { ...old?.statOverrides ?? {} } };
      if (v === null) delete next.statOverrides[stat];
      else next.statOverrides[stat] = v;
      return pruneTutorialOverride(next);
    })
  }));
};
var setForcedRoster = (data2, tideId, ids) => patchTideAt(data2, tideId, (t) => ({
  ...t,
  tutorialSetup: { ...t.tutorialSetup ?? defaultTutorialSetup(data2), forcedRoster: [...ids] }
}));
var setTutorialSetup = (data2, tideId, key, raw) => patchTideAt(data2, tideId, (t) => {
  const setup = { ...t.tutorialSetup ?? defaultTutorialSetup(data2) };
  if (key === "guaranteedWin") setup.guaranteedWin = raw === true || raw === "true";
  else {
    const v = readNum(String(raw), { key, label: "", hint: "", min: 1, max: 10, integer: true });
    if (v === null) return t;
    setup.teachingTiers = v;
  }
  return { ...t, tutorialSetup: setup };
});
var addTutorialStep = (data2, tideId) => patchTideAt(data2, tideId, (t) => {
  const maxRound = (t.tutorialSteps ?? []).reduce((m, s) => Math.max(m, Number(s.round) || 0), 0);
  return { ...t, tutorialSteps: [...t.tutorialSteps ?? [], { round: maxRound + 1, hint: "" }] };
});
var patchTutorialStep = (data2, tideId, index, p) => patchTideAt(data2, tideId, (t) => ({
  ...t,
  tutorialSteps: (t.tutorialSteps ?? []).map((s, i) => i === index ? { ...s, ...p } : s)
}));
var removeTutorialStep = (data2, tideId, index) => patchTideAt(data2, tideId, (t) => ({ ...t, tutorialSteps: (t.tutorialSteps ?? []).filter((_, i) => i !== index) }));
var patchRewardAt = (data2, tideId, block, fn) => patchTideAt(data2, tideId, (t) => ({
  ...t,
  rewards: {
    ...t.rewards ?? {},
    [block]: fn(t.rewards?.[block] ?? emptyRewardBlock())
  }
}));
var patchRewardNumber = (data2, tideId, block, key, raw) => {
  const meta = key === "lineDelta" ? { key, label: "", hint: "", min: -100, max: 100, integer: true } : { key, label: "", hint: "", min: 0, max: 24, integer: true };
  const v = readNum(raw, meta);
  if (v === null) return data2;
  return patchRewardAt(data2, tideId, block, (b) => ({ ...b, [key]: v }));
};
var setRewardNextEvent = (data2, tideId, block, raw) => patchRewardAt(data2, tideId, block, (b) => ({ ...b, nextEventId: raw.trim() || null }));
var setRewardFlag = (data2, tideId, block, key, value) => {
  const k = (key ?? "").trim();
  if (!k) return data2;
  return patchRewardAt(data2, tideId, block, (b) => ({ ...b, setFlags: { ...b.setFlags ?? {}, [k]: value } }));
};
var setPerSentinelChange = (data2, tideId, block, charId, stat, raw) => {
  if (!TIDE_CHAR_STAT_OPTIONS.some((o) => o.value === stat)) return data2;
  const cid = (charId ?? "").trim();
  if (!cid) return data2;
  const v = readNum(raw);
  return patchRewardAt(data2, tideId, block, (b) => {
    const list = [...b.perSentinelChanges?.[cid] ?? []];
    const at = list.findIndex((c) => c.stat === stat);
    if (v === null) {
      if (at >= 0) list.splice(at, 1);
    } else {
      const next = { target: cid, stat, value: v };
      if (at >= 0) list[at] = next;
      else list.push(next);
    }
    return { ...b, perSentinelChanges: { ...b.perSentinelChanges ?? {}, [cid]: list } };
  });
};
var setPlayerChange = (data2, tideId, block, stat, raw) => {
  if (!TIDE_PLAYER_STAT_OPTIONS.some((o) => o.value === stat)) return data2;
  const v = readNum(raw);
  return patchRewardAt(data2, tideId, block, (b) => {
    const list = [...b.playerChanges ?? []];
    const at = list.findIndex((c) => c.stat === stat);
    if (v === null) {
      if (at >= 0) list.splice(at, 1);
    } else {
      const next = { target: "PLAYER", stat, value: v };
      if (at >= 0) list[at] = next;
      else list.push(next);
    }
    return { ...b, playerChanges: list };
  });
};
var renameRewardStat = (data2, tideId, block, scope, charId, index, stat) => {
  const allowed = scope === "perSentinel" ? TIDE_CHAR_STAT_OPTIONS : TIDE_PLAYER_STAT_OPTIONS;
  if (!allowed.some((o) => o.value === stat)) return data2;
  return patchRewardAt(data2, tideId, block, (b) => {
    if (scope === "perSentinel") {
      const list2 = [...b.perSentinelChanges?.[charId] ?? []];
      if (!list2[index]) return b;
      list2[index] = { ...list2[index], stat };
      return { ...b, perSentinelChanges: { ...b.perSentinelChanges ?? {}, [charId]: list2 } };
    }
    const list = [...b.playerChanges ?? []];
    if (!list[index]) return b;
    list[index] = { ...list[index], stat };
    return { ...b, playerChanges: list };
  });
};
var setSentinelMeta = (data2, charId, p) => ({
  ...data2,
  sentinelMeta: patchRecord(data2.sentinelMeta, charId, (old) => ({ ...old ?? defaultMeta(), ...p }))
});
var addSentinelMeta = (data2, charId) => {
  const cid = (charId ?? "").trim();
  if (!cid || data2.sentinelMeta?.[cid]) return data2;
  return { ...data2, sentinelMeta: { ...data2.sentinelMeta ?? {}, [cid]: defaultMeta() } };
};
var ensureCharacterConfig = (data2, charId) => {
  const cid = (charId ?? "").trim();
  if (!cid) return data2;
  const withMeta = addSentinelMeta(data2, cid);
  return {
    ...withMeta,
    tides: (withMeta.tides ?? []).map((t) => t.tutorial || t.eligibilityOverrides?.[cid] ? t : {
      ...t,
      eligibilityOverrides: {
        ...t.eligibilityOverrides ?? {},
        [cid]: { ...t.eligibility ?? { minCraving: 0, maxPollution: 100, maxParanoia: 100 } }
      }
    })
  };
};
var renameCharacterKey = (data2, from, to) => {
  const a = (from ?? "").trim();
  const b = (to ?? "").trim();
  if (!a || !b || a === b) return data2;
  const move = (map) => {
    const out = { ...isObj2(map) ? map : {} };
    if (!Object.prototype.hasOwnProperty.call(out, a)) return out;
    if (!Object.prototype.hasOwnProperty.call(out, b)) out[b] = out[a];
    delete out[a];
    return out;
  };
  return {
    ...data2,
    sentinelMeta: move(data2.sentinelMeta),
    tides: (data2.tides ?? []).map((t) => ({
      ...t,
      eligibilityOverrides: move(t.eligibilityOverrides),
      tutorialOverrides: move(t.tutorialOverrides),
      tutorialSetup: t.tutorialSetup ? { ...t.tutorialSetup, forcedRoster: (t.tutorialSetup.forcedRoster ?? []).map((id) => id === a ? b : id) } : t.tutorialSetup,
      rewards: Object.keys(t.rewards ?? {}).reduce((acc, block) => {
        const rb = t.rewards[block];
        acc[block] = { ...rb, perSentinelChanges: move(rb?.perSentinelChanges) };
        return acc;
      }, {})
    }))
  };
};
var cascadeRemoveCharacter = (data2, charId) => {
  const cid = (charId ?? "").trim();
  if (!cid) return data2;
  const del = (map) => {
    const out = { ...isObj2(map) ? map : {} };
    delete out[cid];
    return out;
  };
  const sentinelMeta = del(data2.sentinelMeta);
  return {
    ...data2,
    sentinelMeta,
    tides: (data2.tides ?? []).map((t) => ({
      ...t,
      eligibilityOverrides: del(t.eligibilityOverrides),
      tutorialOverrides: del(t.tutorialOverrides),
      tutorialSetup: t.tutorialSetup ? { ...t.tutorialSetup, forcedRoster: (t.tutorialSetup.forcedRoster ?? []).filter((id) => id !== cid) } : t.tutorialSetup,
      rewards: Object.keys(t.rewards ?? {}).reduce((acc, block) => {
        const rb = t.rewards[block];
        acc[block] = { ...rb, perSentinelChanges: del(rb?.perSentinelChanges) };
        return acc;
      }, {})
    }))
  };
};
var orphanTideKeys = (data2, characters) => {
  const valid = new Set((characters ?? []).map((c) => String(c.id)));
  const found = /* @__PURE__ */ new Set();
  const note = (id) => {
    if (id && !valid.has(id)) found.add(id);
  };
  Object.keys(data2.sentinelMeta ?? {}).forEach(note);
  for (const t of data2.tides ?? []) {
    Object.keys(t.eligibilityOverrides ?? {}).forEach(note);
    Object.keys(t.tutorialOverrides ?? {}).forEach(note);
    (t.tutorialSetup?.forcedRoster ?? []).forEach(note);
    for (const block of TIDE_REWARD_BLOCKS2) {
      Object.keys(t.rewards?.[block]?.perSentinelChanges ?? {}).forEach(note);
    }
  }
  return [...found].sort();
};
export {
  TIDE_BOND_FIELDS,
  TIDE_CHAR_STAT_OPTIONS,
  TIDE_COMMANDS2 as TIDE_COMMANDS,
  TIDE_DEFY_KINDS2 as TIDE_DEFY_KINDS,
  TIDE_ELIGIBILITY_FIELDS,
  TIDE_FORM_FIELDS,
  TIDE_GLOBAL_FIELDS,
  TIDE_HP_FIELDS,
  TIDE_HP_MODES,
  TIDE_PATTERNS2 as TIDE_PATTERNS,
  TIDE_PLAYER_STAT_OPTIONS,
  TIDE_POLLUTION_FIELDS,
  TIDE_POSITIONS2 as TIDE_POSITIONS,
  TIDE_REWARD_BLOCKS2 as TIDE_REWARD_BLOCKS,
  TIDE_ROLE_FIELDS,
  TIDE_SOOTHE_FIELDS,
  TIDE_STRENGTH_FIELDS,
  TIDE_SYNERGY_FIELDS,
  TIDE_TUTORIAL_STAT_OPTIONS,
  addBondTier,
  addDefyChange,
  addSentinelMeta,
  addTide,
  addTutorialStep,
  addWave,
  cascadeRemoveCharacter,
  docToDataFiles,
  duplicateTide,
  ensureCharacterConfig,
  fillDoc,
  orphanTideKeys,
  patchBondTier,
  patchDefy,
  patchDefyChange,
  patchEligibilityField,
  patchForm,
  patchHpMode,
  patchHpPerUnit,
  patchHpTemplate,
  patchLogConfig,
  patchPollutionRule,
  patchRewardNumber,
  patchRoleThreshold,
  patchSootheRule,
  patchStrengthField,
  patchSynergy,
  patchTideGlobal,
  patchTideMeta,
  patchTutorialStep,
  patchWave,
  removeBondTier,
  removeDefyChange,
  removeEligibilityOverride,
  removeTide,
  removeTutorialStep,
  removeWave,
  renameCharacterKey,
  renameRewardStat,
  setActionStartTideId,
  setEligibilityOverride,
  setForcedRoster,
  setFormUnlocked,
  setPerSentinelChange,
  setPlayerChange,
  setPollutionOverride,
  setRewardFlag,
  setRewardNextEvent,
  setSentinelMeta,
  setSootheOverride,
  setTideGlobalFlag,
  setTideLabel,
  setTutorialOverride,
  setTutorialSetup,
  setTutorialStatOverride,
  tutorialThresholdProblemsOf,
  validateContentDoc,
  validateDoc
};
