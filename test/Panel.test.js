const { test } = require("node:test")
const assert = require("node:assert")
const { execFileSync } = require("node:child_process")
const { readFileSync } = require("node:fs")
const { join } = require("node:path")
const { runInNewContext } = require("node:vm")

const ScheduleModel = require("../ScheduleModel.js")
const panel = readFileSync(join(__dirname, "../Panel.qml"), "utf8")

function deadlineCheck(root) {
  const source = panel.match(/^  function checkDeadline\(\) \{[\s\S]*?^  \}/m)
  assert.ok(source, "Panel defines checkDeadline")
  const Util = {
    shellQuote: (value) => "'" + value.replace(/'/g, "'\\''") + "'"
  }
  runInNewContext(source[0] + "\ncheckDeadline()", { root, ScheduleModel, Util })
}

test("deadline notification separates options from a leading-dash task title", () => {
  const title = "- Review today's schedule"
  const commands = []
  const root = {
    activeSlot: { id: "slot", title, remainingSeconds: 60 },
    notificationsEnabled: true,
    warningMinutes: 5,
    lastAnnouncedId: "",
    bar: { run: (command) => commands.push(command) }
  }

  deadlineCheck(root)
  deadlineCheck(root)
  assert.strictEqual(commands.length, 1)
  const argv = execFileSync("bash", ["-c", 'notify-send() { printf "%s\\0" "$@"; }; ' + commands[0]], {
    encoding: "utf8"
  }).split("\0").slice(0, -1)
  assert.deepStrictEqual(argv, [
    "-a", "deadline-timer", "--", "Deadline approaching", title + " - 01:00 remaining"
  ])
})

test("deadline check does not dispatch without an active slot or notification runner", () => {
  deadlineCheck({
    activeSlot: null,
    notificationsEnabled: true,
    bar: { run: () => assert.fail("notification sent without an active slot") }
  })
  deadlineCheck({
    activeSlot: { id: "slot", title: "Review", remainingSeconds: 60 },
    notificationsEnabled: true,
    warningMinutes: 5,
    lastAnnouncedId: "",
    bar: {}
  })
})

test("bar and tooltip bind the task status to plain-text renderers", () => {
  for (const id of ["barLabel", "tooltipLabel"]) {
    const renderer = panel.match(new RegExp(
      "^( +)Text \\{\\n +id: " + id + "\\n([\\s\\S]*?)^\\1\\}", "m"
    ))
    assert.ok(renderer, id + " is a Text item")
    assert.match(renderer[2], /^ +textFormat: Text\.PlainText$/m)
    assert.match(renderer[2], /^ +text: root\.statusText$/m)
  }
  assert.match(panel, /labelVisible: false/)
  assert.doesNotMatch(panel, /tooltipText: root\.statusText/)
})
