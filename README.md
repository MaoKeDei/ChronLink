# chronlink-launcher

> 竹络 | ChronLink Minecraft 启动器

| 产品线 | 可见性 | 主语言 | 最后更新 |
|---|---|---|---|
| 竹络 ChronLink 启动器线 `camzy-chronlink` | 🌐 公开 | Rust | 2027-01-02 |

## 正文

<div align="center">
  <img src="./apps/app/icons/128x128@2x.png" width="128" height="128" alt="竹络 ChronLink" />
  <h1>竹络 ChronLink</h1>
  <p><strong>跨平台 Minecraft 桌面客户端 · 竹青配色 · 熊猫竹节图标 · 鸿蒙字体</strong></p>

  <p>
    <a href="https://github.com/MaoKeDei/chronlink-launcher-releases/stargazers">
      <img src="https://img.shields.io/github/stars/MaoKeDei/chronlink-launcher-releases?style=for-the-badge&logo=github&color=4c8b4f" alt="Stars" />
    </a>
    <a href="./apps/app/COPYING.md">
      <img src="https://img.shields.io/badge/License-GPL--3.0-blue.svg?style=for-the-badge" alt="License: GPL-3.0" />
    </a>
  </p>

  <p><small>代码遵循 GPL-3.0-only（见 <a href="./apps/app/COPYING.md">apps/app/COPYING.md</a>）；文档与美术素材遵循 CC BY-NC-SA 4.0（见 <a href="COPYING.md">COPYING.md</a>）。</small></p>
</div>


**竹络 ChronLink** 是一款免费、开源、跨平台的 Minecraft Java 版第三方启动器，支持在一个客户端中搜索、安装和更新来自 Modrinth 与 CurseForge 的模组、整合包、资源包和光影，并提供实例管理、多种账户认证、个性化外观与竹络实验室工具。

本项目基于 [Modrinth App](https://github.com/modrinth/code) 构建，移除了不适用于本项目的商业化模块，专注于提供纯净、无广告的桌面启动体验。

本项目与客户端项目 Axolotl Client 无任何关联。

_(注：本项目是调用 Modrinth 公开 API 的独立客户端，与 Rinth, Inc. 无任何关联。)_

## 核心优势

- **真跨平台体验**：告别繁琐的环境配置，原生支持 Windows（x64 与 ARM64）及主流 Linux 发行版。
- **现代化内容生态**：集成 Modrinth 和 CurseForge，可在启动器中一键浏览。游戏实例、整合包、模组、资源包及光影均可一键安装与升级，彻底告别手动管理依赖的痛苦。
- **高度定制化**：无论是主题色调、背景图片，还是离线皮肤，核心功能与视觉展现均由你自由支配。
- **All in one 全新体验**：启动器内置「实验室」功能，囊括种子地图、投影工坊等海量使用工具，带来全新原生轮椅体验。

## 核心架构与技术栈

竹络 ChronLink 采用现代化的混合架构（Hybrid Architecture），兼具原生应用的卓越性能与 Web 前端的灵活性：

- **桌面运行时核心 (Rust / Tauri)**：
  - **高效后端 (`packages/app-lib`)**：基于 Rust 构建，提供强类型实例管理、SQLite 状态持久化、迁移控制与多线程并发下载引擎。
  - **安全容器 (`apps/app`)**：基于 Tauri 2 构建的轻量原生壳，实现高效的 IPC 调用与原生系统级集成。
- **现代化前端界面 (Vue 3 / Tailwind CSS)**：
  - **桌面客户端 (`apps/app-frontend`)** 使用统一的设计系统 (`packages/ui`)，带来丝滑顺畅的交互体验。官方网站已迁移至独立仓库 `maoxinhe/chronlink-launcher-web`。
- **开放内容与生态集成 (`packages/content-management` & `packages/api-client`)**：
  - 深度集成 Modrinth 与 CurseForge 公开 API，支持一键浏览、搜索、安装及自动更新模组、整合包、光影和资源包。
- **账户与个性化 (`Minecraft Auth` & `Skins`)**：
  - 支持正版微软登录（Microsoft Authentication）、Yggdrasil 第三方验证及离线皮肤管理。
- **全能实验室工具箱 (`Launcher Tools`)**：
  - 内置投影工坊、种子地图等实用辅助工具，打造一站式 Minecraft 游戏与创作体验。

## 下载与安装

请前往 [GitHub Releases](https://github.com/MaoKeDei/chronlink-launcher-releases/releases/latest) 下载适合你操作系统的最新安装包。
已安装的用户每次均可通过内置的 Tauri 签名校验机制，自动在后台完成更新，无需手动下载安装更新。

| 系统平台                | 推荐下载文件                              |
| ----------------------- | ----------------------------------------- |
| **Windows** (10/11)     | 下载 `.exe` (NSIS) 安装程序，含 x64 与 ARM64 |
| **Linux** (x64)         | 提供 `.AppImage`，`.deb`，`.rpm` 多种格式 |

## 贡献者

感谢所有为竹络 ChronLink 做出贡献的开发者与社区伙伴。完整名单见 [贡献者列表](https://github.com/MaoKeDei/chronlink-launcher-releases/graphs/contributors)。

---

## 参与项目开发

竹络 ChronLink 的进步离不开社区的反馈与贡献。
如果遇到 Bug 或有新的功能点子，欢迎提交 Issue。如需搭建本地开发环境或查阅打包发布规范，请阅读详细的 [贡献指南 (CONTRIBUTING.md)](CONTRIBUTING.md)。
参与社区和贡献代码前，也请先阅读[行为准则 (CODE_OF_CONDUCT.md)](CODE_OF_CONDUCT.md)。

## 同线仓库

- [`ChronLink-releases`](https://github.com/MaoKeDei/chronlink-launcher-releases) — 竹络 ChronLink 公开发布元数据与版本目录
- [`chronlink-monitor`](https://github.com/MaoKeDei/chronlink-monitor) — 竹络 ChronLink 构建看板 · 只读
- [`maokedei.github.io`](https://github.com/MaoKeDei/maokedei.github.io) — 竹络构建看板 CDN 源站
- [`chronlink-backup`](https://github.com/maoxinhe/chronlink-backup) — Private backup mirror of ChronLink (竹络 ChronLink)
- [`chronlink-docs`](https://github.com/maoxinhe/chronlink-docs) — ChronLink 使用手册（VuePress + Plume）
- [`chronlink-launcher-web`](https://github.com/maoxinhe/chronlink-launcher-web) — 竹络 ChronLink 启动器官网（GitHub Pages）
- [`chronlink-legacy`](https://github.com/maoxinhe/chronlink-legacy) — 竹络 ChronLink · 跨平台的 Minecraft 启动器（GPL-3.0）

---

- 分类索引：[`MaoKeDei/repo-map`](https://github.com/MaoKeDei/repo-map)
- 命名约定：`<产品线>-<角色>`；第三方项目保留上游名称并打 `third-party-fork`
- 私有项目统一置于 `MaoKeDei` 组织
