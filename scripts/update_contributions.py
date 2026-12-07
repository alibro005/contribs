
import json
import os
import urllib.parse
import urllib.request
from pathlib import Path

USERNAME = "alibro005"
MAX_PAGES = 3
MAX_REPOS = 40

API = "https://api.github.com"
TOKEN = os.environ["GITHUB_TOKEN"]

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

    with urllib.request.urlopen(request, timeout=30) as response:
        return json.loads(response.read())


def main():
    user = gh(f"/users/{USERNAME}")

    excluded = " ".join(
        f"-user:{owner}"
        for owner in [USERNAME, *EXTRA_EXCLUDED_OWNERS]
    )

    query = urllib.parse.quote(
        f"author:{USERNAME} type:pr is:merged is:public {excluded}"
    )

    prs = []

    for page in range(1, MAX_PAGES + 1):
        endpoint = (
            f"/search/issues?q={query}"
            f"&sort=updated&order=desc&per_page=100&page={page}"
        )

        items = gh(endpoint)["items"]
        prs.extend(items)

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
            "merged": (
                pr.get("pull_request", {}).get("merged_at")
                or pr["closed_at"]
            ),
        })

    project_list = list(projects.values())

    for project in project_list:
        project["prs"].sort(
            key=lambda pr: pr["merged"],
            reverse=True,
        )

    total_stars = 0

    for project in project_list[:MAX_REPOS]:
        try:
            repo = gh(f"/repos/{project['full']}")

            project["stars"] = repo["stargazers_count"]
            project["lang"] = repo["language"]
            project["desc"] = repo["description"]

            total_stars += repo["stargazers_count"]

        except Exception as error:
            print(f"Could not fetch {project['full']}: {error}")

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

    print(f"Updated {len(prs)} PRs across {len(project_list)} repositories.")


if __name__ == "__main__":
    main()
