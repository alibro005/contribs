import http.client
import json
import os
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

USERNAME = "alibro005"
MAX_PAGES = 10
MAX_REPOS = 40

API = "https://api.github.com"
TOKEN = os.environ.get("GITHUB_TOKEN")
ACHIEVEMENT_API = (
    "https://oss.imagine.art/api/certificate/IA-2026-T50-1706E172"
)

EXTRA_EXCLUDED_OWNERS = []


def gh(endpoint):
    request = urllib.request.Request(
        f"{API}{endpoint}",
        headers={
            "Accept": "application/vnd.github+json",
            "Authorization": f"Bearer {TOKEN}",
            "X-GitHub-Api-Version": "2022-11-28",
        },
    )

    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.loads(response.read())

    except urllib.error.HTTPError as error:
        details = error.read().decode("utf-8", errors="replace")
        if error.code == 429 or (
            error.code == 403
            and (
                "rate limit" in details.lower()
                or error.headers.get("X-RateLimit-Remaining") == "0"
            )
        ):
            raise RuntimeError(
                f"GitHub API rate limit exceeded ({error.code}): {details}"
            ) from error

        raise RuntimeError(
            f"GitHub API error ({error.code}): {details}"
        ) from error

    except urllib.error.URLError as error:
        raise RuntimeError(
            f"Could not connect to GitHub API: {error}"
        ) from error


def update_achievement():
    request = urllib.request.Request(
        ACHIEVEMENT_API,
        headers={"Accept": "application/json"},
    )
    output = Path("data/achievements.json")

    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            if not 200 <= response.status < 300:
                raise RuntimeError(
                    f"ImagineArt API returned HTTP {response.status}"
                )

            achievement = json.loads(response.read())

    except (
        OSError,
        TimeoutError,
        urllib.error.URLError,
        http.client.HTTPException,
        json.JSONDecodeError,
        UnicodeDecodeError,
        RuntimeError,
    ) as error:
        print(f"Warning: Could not fetch achievement data: {error}")
        return

    if not isinstance(achievement, dict) or achievement.get("valid") is not True:
        print("Warning: ImagineArt API returned invalid achievement data.")
        return

    content = json.dumps(achievement, indent=2, ensure_ascii=False) + "\n"
    output.parent.mkdir(parents=True, exist_ok=True)

    if output.exists() and output.read_text(encoding="utf-8") == content:
        print("Achievement data is unchanged.")
        return

    output.write_text(content, encoding="utf-8")
    print(f"Achievement data updated: {output}")


def main():
    if not TOKEN:
        raise RuntimeError("GITHUB_TOKEN environment variable is missing.")

    print(f"Fetching GitHub profile for {USERNAME}...")

    user = gh(f"/users/{USERNAME}")

    excluded = " ".join(
        f"-user:{owner}"
        for owner in [USERNAME, *EXTRA_EXCLUDED_OWNERS]
    )

    query = (
        f"author:{USERNAME} "
        f"type:pr is:merged is:public {excluded}"
    )

    prs = []

    print("Fetching merged public pull requests...")

    for page in range(1, MAX_PAGES + 1):
        params = urllib.parse.urlencode({
            "q": query,
            "sort": "updated",
            "order": "desc",
            "per_page": 100,
            "page": page,
        })

        result = gh(f"/search/issues?{params}")
        items = result["items"]

        prs.extend(items)

        print(f"Page {page}: fetched {len(items)} PRs")

        if len(items) < 100:
            break

    projects = {}

    for pr in prs:
        full = pr["repository_url"].replace(
            f"{API}/repos/", ""
        )

        if full not in projects:
            projects[full] = {
                "full": full,
                "prs": [],
                "stars": None,
                "lang": None,
                "desc": None,
            }

        projects[full]["prs"].append({
            "title": pr["title"],
            "url": pr["html_url"],
            "number": pr["number"],
            "merged": pr["closed_at"],
        })

    project_list = list(projects.values())

    for project in project_list:
        project["prs"].sort(
            key=lambda pr: pr["merged"] or "",
            reverse=True,
        )

    metadata_projects = project_list[:MAX_REPOS]
    print(
        f"Fetching metadata for {len(metadata_projects)} of "
        f"{len(project_list)} repositories (limit: {MAX_REPOS})..."
    )

    for index, project in enumerate(metadata_projects, start=1):
        try:
            repo = gh(f"/repos/{project['full']}")

            project["stars"] = repo["stargazers_count"]
            project["lang"] = repo["language"]
            project["desc"] = repo["description"]

            print(
                f"[{index}/{len(metadata_projects)}] "
                f"Fetched {project['full']}"
            )

        except RuntimeError as error:
            if "rate limit" in str(error).lower():
                raise

            print(f"Warning: {error}")
            print(f"Could not fetch {project['full']}")

    total_stars = sum(
        project["stars"] or 0
        for project in project_list
    )

    data = {
        "profile": {
            "login": user["login"],
            "name": user.get("name"),
            "avatar_url": user["avatar_url"],
            "html_url": user["html_url"],
            "bio": user.get("bio"),
        },
        "stats": {
            "total_prs": len(prs),
            "total_repositories": len(project_list),
            "total_stars": total_stars,
        },
        "projects": project_list,
    }

    output = Path("data/contributions.json")
    output.parent.mkdir(parents=True, exist_ok=True)

    output.write_text(
        json.dumps(data, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    print("\nContribution data updated successfully.")
    print(f"Total PRs: {len(prs)}")
    print(f"Total repositories: {len(project_list)}")
    print(f"Total stars: {total_stars}")
    print(f"Output: {output}")

    update_achievement()


if __name__ == "__main__":
    main()
