"""Synchronize GitHub repository contributors across all branches into main README.md."""

from __future__ import annotations

import io
import json
import os
import re
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw

START_MARKER = "<!-- CONTRIBUTORS:START -->"
END_MARKER = "<!-- CONTRIBUTORS:END -->"
AVATAR_OUT_DIR = Path(".github/contributors")
README_PATH = Path("README.md")
CIRCLE_SIZE = 128
DISPLAY_SIZE = 56


def github_get(url: str, token: str) -> Any:
    req = urllib.request.Request(
        url,
        headers={
            "Accept": "application/vnd.github+json",
            "User-Agent": "opticrowd-contributors-bot",
            **({"Authorization": f"Bearer {token}"} if token else {}),
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def download_circle_avatar(url: str, out_path: Path) -> None:
    req = urllib.request.Request(url, headers={"User-Agent": "opticrowd-contributors-bot"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        raw = resp.read()
    with Image.open(io.BytesIO(raw)) as img:
        rgba = img.convert("RGBA")
        # Crop center square first in case an avatar is non-square
        w, h = rgba.size
        side = min(w, h)
        left = (w - side) // 2
        top = (h - side) // 2
        square = rgba.crop((left, top, left + side, top + side)).resize(
            (CIRCLE_SIZE, CIRCLE_SIZE), Image.Resampling.LANCZOS
        )

        # Render 4x supersampled circular alpha mask for crisp anti-aliased edges
        mask_hi = Image.new("L", (CIRCLE_SIZE * 4, CIRCLE_SIZE * 4), 0)
        draw = ImageDraw.Draw(mask_hi)
        draw.ellipse((0, 0, CIRCLE_SIZE * 4 - 1, CIRCLE_SIZE * 4 - 1), fill=255)
        mask = mask_hi.resize((CIRCLE_SIZE, CIRCLE_SIZE), Image.Resampling.LANCZOS)

        out = Image.new("RGBA", (CIRCLE_SIZE, CIRCLE_SIZE), (0, 0, 0, 0))
        out.paste(square, (0, 0), mask)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out.save(out_path, format="PNG", optimize=True)


def is_human(login: str | None, acct_type: str | None) -> bool:
    if not login:
        return False
    if acct_type and acct_type.lower() != "user":
        return False
    return not login.endswith("[bot]")


def main() -> None:
    repo = os.environ["GITHUB_REPOSITORY"]
    owner_login = repo.split("/", 1)[0]
    token = os.environ.get("GITHUB_TOKEN", "")
    api_base = f"https://api.github.com/repos/{repo}"

    contributors: dict[str, dict[str, Any]] = {}

    def record(login: str, user_id: Any, html_url: str, avatar_url: str, weight: int = 1) -> None:
        key = login.lower()
        existing = contributors.get(key)
        if existing:
            existing["weight"] = max(existing["weight"], weight)
            if not existing["avatar_url"] and avatar_url:
                existing["avatar_url"] = avatar_url
            return
        contributors[key] = {
            "login": login,
            "id": user_id,
            "html_url": html_url or f"https://github.com/{login}",
            "avatar_url": avatar_url or f"https://github.com/{login}.png?size=256",
            "weight": weight,
        }

    # 1. Default branch /contributors stats
    try:
        for item in github_get(f"{api_base}/contributors?anon=0&per_page=100", token):
            login = item.get("login")
            if is_human(login, item.get("type")):
                record(
                    login=login,
                    user_id=item.get("id"),
                    html_url=item.get("html_url", ""),
                    avatar_url=item.get("avatar_url", ""),
                    weight=int(item.get("contributions", 1)) + 1000,
                )
    except urllib.error.URLError:
        pass

    # 2. All branches commits (ensures organiser & user branch authors are included)
    try:
        branches = github_get(f"{api_base}/branches?per_page=100", token)
        for br in branches:
            bname = br.get("name")
            if not bname:
                continue
            for commit in github_get(f"{api_base}/commits?sha={bname}&per_page=100", token):
                author = commit.get("author") or {}
                login = author.get("login")
                if is_human(login, author.get("type")):
                    record(
                        login=login,
                        user_id=author.get("id"),
                        html_url=author.get("html_url", ""),
                        avatar_url=author.get("avatar_url", ""),
                        weight=10,
                    )
    except urllib.error.URLError:
        pass

    # 3. Merged pull requests targeting main, organiser, or user
    try:
        for pr in github_get(f"{api_base}/pulls?state=closed&per_page=100", token):
            if not pr.get("merged_at"):
                continue
            u = pr.get("user") or {}
            login = u.get("login")
            if is_human(login, u.get("type")):
                record(
                    login=login,
                    user_id=u.get("id"),
                    html_url=u.get("html_url", ""),
                    avatar_url=u.get("avatar_url", ""),
                    weight=5,
                )
    except urllib.error.URLError:
        pass

    # 4. Immediate merged PR event payload fallback (handles GitHub API propagation delay)
    pr_login = os.environ.get("MERGED_PR_USER_LOGIN", "").strip()
    pr_type = os.environ.get("MERGED_PR_USER_TYPE", "").strip()
    if is_human(pr_login, pr_type):
        record(
            login=pr_login,
            user_id=os.environ.get("MERGED_PR_USER_ID", ""),
            html_url=os.environ.get("MERGED_PR_USER_HTML", ""),
            avatar_url=os.environ.get("MERGED_PR_USER_AVATAR", ""),
            weight=5,
        )

    # Sort owner first, then highest weight / alphabetical
    ordered = sorted(
        contributors.values(),
        key=lambda c: (c["login"].lower() != owner_login.lower(), -c["weight"], c["login"].lower()),
    )

    badges: list[str] = []
    for c in ordered:
        safe_login = re.sub(r"[^A-Za-z0-9_.-]", "", c["login"])
        avatar_rel = f".github/contributors/{safe_login}.png"
        avatar_src = c["avatar_url"]
        if "?" in avatar_src:
            avatar_src = f"{avatar_src}&s=256"
        else:
            avatar_src = f"{avatar_src}?s=256"
        try:
            download_circle_avatar(avatar_src, Path(avatar_rel))
        except Exception:
            if not Path(avatar_rel).exists():
                continue
        badges.append(
            f'  <a href="{c["html_url"]}" title="@{c["login"]}"><img src="{avatar_rel}" width="{DISPLAY_SIZE}" height="{DISPLAY_SIZE}" alt="@{c["login"]}" /></a>'
        )

    if not README_PATH.exists():
        return
    readme = README_PATH.read_text(encoding="utf-8")
    if START_MARKER not in readme or END_MARKER not in readme:
        return

    block = f'{START_MARKER}\n<p align="left">\n' + "\n".join(badges) + f'\n</p>\n{END_MARKER}'
    updated = re.sub(
        re.escape(START_MARKER) + r".*?" + re.escape(END_MARKER),
        block,
        readme,
        flags=re.DOTALL,
    )
    if updated != readme:
        README_PATH.write_text(updated, encoding="utf-8")


if __name__ == "__main__":
    main()
