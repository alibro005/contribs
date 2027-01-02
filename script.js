// Configuration
const DATA_URL = "./data/contributions.json";
const ACHIEVEMENTS_URL = "./data/achievements.json";

const $ = (selector) => document.querySelector(selector);

const MIN_LOADER_TIME = 500;
const loaderStartedAt = performance.now();

let projects = [];

// Loading
function hidePageLoader() {
  const elapsed = performance.now() - loaderStartedAt;
  const remaining = Math.max(0, MIN_LOADER_TIME - elapsed);

  setTimeout(() => {
    document.body.classList.remove("is-loading");

    const loader = $("#page-loader");

    if (loader) {
      loader.hidden = true;
      loader.style.display = "";
    }
  }, remaining);
}

// HTML escaping
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char],
  );

// Merge icon
const MERGE_ICON = `
<svg viewBox="0 0 16 16" aria-hidden="true">
  <path d="M5.45 5.154A4.25 4.25 0 0 0 9.25 7.5h1.378a2.251 2.251 0 1 1 0 1.5H9.25A5.734 5.734 0 0 1 5 7.123v3.505a2.25 2.25 0 1 1-1.5 0V5.372a2.25 2.25 0 1 1 1.95-.218ZM4.25 13.5a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm8.5-4.5a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5ZM5 3.25a.75.75 0 1 0 0 .005V3.25Z"/>
</svg>
`;

// Date formatting
function fmtDate(iso) {
  if (!iso) return "Unknown date";

  const date = new Date(iso);

  if (Number.isNaN(date.getTime())) {
    return "Unknown date";
  }

  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function safeHttpsUrl(value) {
  try {
    const url = new URL(value);

    if (
      url.protocol !== "https:" ||
      url.hostname !== "oss.imagine.art"
    ) {
      return null;
    }

    return url.href;
  } catch {
    return null;
  }
}

// Load achievement data independently from contributions.
async function loadAchievement() {
  try {
    const response = await fetch(ACHIEVEMENTS_URL);

    if (!response.ok) {
      throw new Error(
        `Could not load achievements.json (${response.status})`,
      );
    }

    const achievement = await response.json();

    if (!achievement || achievement.valid !== true) {
      throw new Error("Invalid achievement data format");
    }

    const fields = [
      ["Issued", achievement.issued_at],
      ["Live rank", achievement.live_rank],
      ["Best rank", achievement.best_rank],
      ["Score", achievement.score],
      ["Merged PRs", achievement.merged_prs],
    ].filter(([, value]) => value != null);

    const verifyUrl = safeHttpsUrl(achievement.verify_url);
    const card = $("#achievement");

    card.innerHTML = `
      <div class="achievement-heading">
        <div>
          <p class="eyebrow">ACHIEVEMENT</p>
          <h3>${esc(achievement.tier || achievement.display_name || "")}</h3>
          ${achievement.issuer ? `<p>${esc(achievement.issuer)}</p>` : ""}
        </div>
        ${
          verifyUrl
            ? `<a href="${esc(verifyUrl)}" target="_blank" rel="noopener noreferrer">Verify certificate</a>`
            : ""
        }
      </div>
      <dl class="achievement-details">
        ${fields
          .map(
            ([label, value]) => `
              <div>
                <dt>${esc(label)}</dt>
                <dd>${esc(value)}</dd>
              </div>
            `,
          )
          .join("")}
      </dl>
    `;
    card.hidden = false;
  } catch (error) {
    console.error("Achievement loading error:", error);
  }
}

// Theme
const themeToggle = $("#theme-toggle");
const themeIcon = $("#theme-icon");

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;

  const isDark = theme === "dark";

  if (themeIcon) {
    themeIcon.textContent = isDark ? "☀" : "☾";
  }

  if (themeToggle) {
    themeToggle.setAttribute(
      "aria-label",
      isDark ? "Switch to light mode" : "Switch to dark mode",
    );

    themeToggle.title = isDark
      ? "Switch to light mode"
      : "Switch to dark mode";
  }
}

let savedTheme = null;

try {
  savedTheme = localStorage.getItem("contribs-theme");
} catch {
  // Storage may be unavailable.
}

setTheme(
  savedTheme === "light" || savedTheme === "dark"
    ? savedTheme
    : "dark",
);

themeToggle?.addEventListener("click", () => {
  const currentTheme = document.documentElement.dataset.theme;

  const nextTheme =
    currentTheme === "dark" ? "light" : "dark";

  setTheme(nextTheme);

  try {
    localStorage.setItem("contribs-theme", nextTheme);
  } catch {
    // Theme still works for this page session.
  }
});

// Load contribution data
async function load() {
  try {
    const response = await fetch(DATA_URL);

    if (!response.ok) {
      throw new Error(
        `Could not load contributions.json (${response.status})`,
      );
    }

    const data = await response.json();

    if (
      !data.profile ||
      !data.profile.login ||
      !Array.isArray(data.projects) ||
      data.projects.some(
        (project) =>
          typeof project.full !== "string" ||
          !Array.isArray(project.prs),
      )
    ) {
      throw new Error("Invalid contribution data format");
    }

    const user = data.profile;

    projects = data.projects;

    // Profile
    $("#avatar").src = user.avatar_url || "";

    $("#name").textContent = user.name || user.login;

    $("#handle").textContent = "@" + user.login;

    $("#bio").textContent = user.bio || "";

    $("#profile").href = user.html_url;

    document.title =
      `${user.name || user.login} · Open source contributions`;

    // Statistics
    const stats = data.stats || {};

    $("#s-prs").textContent =
      stats.total_prs ?? projects.reduce(
        (total, project) => total + project.prs.length,
        0,
      );

    $("#s-repos").textContent =
      stats.total_repositories ?? projects.length;

    $("#s-stars").textContent =
      (stats.total_stars ?? projects.reduce(
        (total, project) => total + (project.stars || 0),
        0,
      )).toLocaleString();

    $("#project-count").textContent =
      `${projects.length} project${projects.length === 1 ? "" : "s"}`;

    // Render
    render();

    hidePageLoader();

  } catch (error) {
    console.error("Contribution loading error:", error);

    $("#list").innerHTML = `
      <div class="state">
        ${esc(error.message)}
        <br>
        Please try again later.
      </div>
    `;

    hidePageLoader();
  }
}

// Render projects
function render() {
  const term = $("#q").value.trim().toLowerCase();

  const sort = $("#sort").value;

  let items = projects
    .map((project) => ({
      ...project,

      prs: project.prs.filter(
        (pr) =>
          !term ||
          project.full.toLowerCase().includes(term) ||
          pr.title.toLowerCase().includes(term),
      ),
    }))
    .filter((project) => project.prs.length);

  const sorters = {
    recent: (a, b) =>
      new Date(b.prs[0].merged) -
      new Date(a.prs[0].merged),

    stars: (a, b) =>
      (b.stars || 0) - (a.stars || 0),

    count: (a, b) =>
      b.prs.length - a.prs.length,

    name: (a, b) =>
      a.full.localeCompare(b.full),
  };

  items.sort(sorters[sort] || sorters.recent);

  if (!items.length) {
    $("#list").innerHTML = `
      <div class="state">
        No merged pull requests
        match this filter.
      </div>
    `;

    return;
  }

  $("#list").innerHTML = items
    .map(
      (project) => `
        <section class="project">

          <div class="ph">

            <div class="ph-top">

              <a
                class="pname"
                href="https://github.com/${esc(project.full)}"
                target="_blank"
                rel="noopener"
              >
                ${esc(project.full)}
              </a>

              <div class="meta">

                ${
                  project.lang
                    ? `<span>${esc(project.lang)}</span>`
                    : ""
                }

                ${
                  project.stars != null
                    ? `
                      <span>
                        <span class="star">★</span>
                        ${project.stars.toLocaleString()}
                      </span>
                    `
                    : ""
                }

                <span>
                  ${project.prs.length}
                  merged
                </span>

              </div>

            </div>

            ${
              project.desc
                ? `
                  <p class="desc">
                    ${esc(project.desc)}
                  </p>
                `
                : ""
            }

          </div>

          ${project.prs
            .map(
              (pr) => `
                <div class="pr">

                  <span class="ico">
                    ${MERGE_ICON}
                  </span>

                  <div>

                    <a
                      class="pr-title"
                      href="${esc(pr.url)}"
                      target="_blank"
                      rel="noopener"
                    >
                      ${esc(pr.title)}
                    </a>

                    <div class="pr-meta">
                      #${pr.number}
                      · merged on
                      ${fmtDate(pr.merged)}
                    </div>

                  </div>

                </div>
              `,
            )
            .join("")}

        </section>
      `,
    )
    .join("");
}

// Search and sorting
$("#q").addEventListener("input", render);

$("#sort").addEventListener("change", render);

// Initialize
loadAchievement();
load();
