const repository = "thiepcuoi-lananh-dohai/thiepcuoi-lananh-dohai.github.io";
const branch = "main";
const api = "https://api.github.com/repos/" + repository;
export const archiveUrl = `https://github.com/${repository}/archive/refs/heads/${branch}.zip`;
const documents = { cover: "index.html", details: "chi-tiet.html", calendar: "tiec-cuoi.ics" };
const photoPath = /^(?:assets\/)?[a-z\d_-]+\.jpg$/i;
const changedError = "Thiệp đã thay đổi trên GitHub. Hãy giữ lại nội dung vừa nhập rồi tải lại trang để chỉnh trên bản mới.";

export class GitHubEditor {
  #token = "";

  async #request(path, method = "GET", body) {
    const headers = {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + this.#token,
      "X-GitHub-Api-Version": "2022-11-28"
    };
    if (body) headers["Content-Type"] = "application/json";
    const response = await fetch(api + path, {
      method,
      headers,
      body: body && JSON.stringify(body),
      cache: "no-store",
      credentials: "omit",
      redirect: "error"
    }).catch(() => { throw Error("Không kết nối được GitHub. Hãy thử lại."); });
    if (response.status === 401) throw Error("Token không hợp lệ hoặc đã hết hạn.");
    if (response.status === 429 || response.headers.get("X-RateLimit-Remaining") === "0") {
      throw Error("GitHub đang giới hạn số yêu cầu. Hãy thử lại sau.");
    }
    if (response.status === 403 || response.status === 404) {
      throw Error("GitHub từ chối yêu cầu. Kiểm tra token đã chọn repo thiepcuoi-lananh-dohai.github.io và cấp quyền Contents: Read and write.");
    }
    if (!response.ok) throw Error("GitHub chưa áp dụng được yêu cầu. Mã lỗi " + response.status + ".");
    return response.json();
  }

  async #head() {
    return (await this.#request("/git/ref/heads/" + branch)).object.sha;
  }

  async connect(token) {
    if (!/^github_pat_[a-z\d_]+$/i.test(token)) throw Error("Hãy nhập fine-grained personal access token từ GitHub.");
    this.#token = token;
    try {
      const revision = await this.#head();
      // A fixed blob checks write access without changing any branch or page.
      await this.#request("/git/blobs", "POST", { content: "Wedding editor access check\n", encoding: "utf-8" });
      const [commit, ...files] = await Promise.all([
        this.#request("/git/commits/" + revision),
        ...Object.values(documents).map((path) => this.#request("/contents/" + path + "?ref=" + revision))
      ]);
      const snapshot = { revision, tree: commit.tree.sha };
      const decoder = new TextDecoder();
      Object.keys(documents).forEach((key, index) => {
        const bytes = Uint8Array.from(atob(files[index].content.replace(/\s/g, "")), (character) => character.charCodeAt(0));
        snapshot[key] = decoder.decode(bytes);
      });
      return snapshot;
    } catch (error) {
      this.disconnect();
      throw error;
    }
  }

  disconnect() {
    this.#token = "";
  }

  photoUrl(path, revision) {
    if (!photoPath.test(path)) return "";
    return `https://raw.githubusercontent.com/${repository}/${revision}/${path}`;
  }

  async save(snapshot, changes) {
    if (await this.#head() !== snapshot.revision) throw Error(changedError);
    const tree = Object.entries(documents).filter(([key]) => changes[key] !== snapshot[key])
      .map(([key, path]) => ({ path, mode: "100644", type: "blob", content: changes[key] }));
    for (const [path, content] of Object.entries(changes.photos)) {
      if (!photoPath.test(path)) throw Error("Đường dẫn ảnh không hợp lệ.");
      const blob = await this.#request("/git/blobs", "POST", { content, encoding: "base64" });
      tree.push({ path, mode: "100644", type: "blob", sha: blob.sha });
    }
    const nextTree = await this.#request("/git/trees", "POST", { base_tree: snapshot.tree, tree });
    const commit = await this.#request("/git/commits", "POST", {
      message: "Cập nhật nội dung thiệp cưới",
      tree: nextTree.sha,
      parents: [snapshot.revision]
    });
    try {
      await this.#request("/git/refs/heads/" + branch, "PATCH", { sha: commit.sha, force: false });
    } catch (error) {
      const head = await this.#head().catch(() => null);
      if (head && head !== commit.sha && head !== snapshot.revision) throw Error(changedError);
      if (head !== commit.sha) throw error;
    }
    return { cover: changes.cover, details: changes.details, calendar: changes.calendar, revision: commit.sha, tree: nextTree.sha };
  }
}
