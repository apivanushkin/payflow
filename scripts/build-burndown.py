"""Burndown проекта по спринтам: docs/report/img/burndown.png
Запуск: python3 scripts/build-burndown.py (нужен matplotlib)."""
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

TOTAL = 84
PLAN = [19, 30, 16, 19]          # SP по плану спринтов (отчёт, раздел 4.2)
DONE = [17, 28, 14, 18]          # SP, реализованные и проверенные к концу спринта
LABELS = ["Старт\n23.10", "Спринт 1\n30.10", "Спринт 2\n06.11", "Спринт 3\n13.11", "Спринт 4\n20.11"]

def remaining(steps):
    out = [TOTAL]
    for s in steps:
        out.append(out[-1] - s)
    return out

ideal, fact = remaining(PLAN), remaining(DONE)
plt.rcParams.update({"font.family": "Liberation Sans", "font.size": 12})
fig, ax = plt.subplots(figsize=(9, 5), dpi=150)
ax.plot(range(5), ideal, "--", color="#8A9AA6", lw=2, marker="o", label="План (по плану спринтов)")
ax.plot(range(5), fact, "-", color="#1FA67F", lw=3, marker="o", ms=8, label="Факт")
for i, v in enumerate(fact):
    ax.annotate(str(v), (i, v), textcoords="offset points", xytext=(0, 10), ha="center", color="#1A2230", fontweight="bold")
ax.set_xticks(range(5), LABELS)
ax.set_ylabel("Осталось в бэклоге, SP")
ax.set_ylim(0, TOTAL + 10)
ax.set_title("Burndown проекта PayFlow Chain (бэклог 84 SP)", loc="left", fontweight="bold")
ax.spines[["top", "right"]].set_visible(False)
ax.grid(axis="y", color="#E3E8EA")
ax.legend(frameon=False, loc="upper right")
fig.tight_layout()
out = Path(__file__).resolve().parent.parent / "docs/report/img/burndown.png"
fig.savefig(out)
print("Готово:", out)
