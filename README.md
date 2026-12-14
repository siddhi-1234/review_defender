# Review Defender

A web app for local businesses (clinics, salons, home-service companies). It does three jobs:

1. **Request**: sends an SMS asking each customer for a Google review after a completed service.
2. **Respond**: drafts polite replies to Google reviews. A person approves before anything is published.
3. **Defend**: spots likely fake or rule-breaking reviews and helps the owner report them to Google. A person always decides; removal is never guaranteed.

**Status:** Milestone M0 (project setup). The dashboard shell and the API health check work. Features come in M1 to M4.

## What is inside

| Folder | What it is |
| --- | --- |
| `server` | The API (Node.js + Express + MongoDB). All business logic lives here. |
| `client` | The website (Next.js + Tailwind CSS). It only shows data and calls the API. |
| `shared` | Types and rules used by both the server and the website. |
| `.github/workflows` | The automatic checks (CI) that run on every upload. |

## What you need first

- Node.js 20 or newer (22 recommended) and Git
- A MongoDB database: a free MongoDB Atlas cluster (recommended) or MongoDB running on your own computer

## First-time setup (Windows PowerShell)

Run these inside the `review-defender` folder.

```powershell
# 1. Download all libraries (takes a few minutes the first time)
npm install

# 2. Create your own settings files from the templates
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env.local
```

Then open `server/.env` and set `MONGODB_URI` to your database address.
For Atlas it looks like `mongodb+srv://USER:PASSWORD@CLUSTER.mongodb.net/review_defender?retryWrites=true&w=majority`.

**Never upload `.env` files or share passwords.** They are already listed in `.gitignore`.

## Run it (two terminals)

The website and the API run separately, so you need two terminals, both inside `review-defender`.

```powershell
# Terminal 1: the API (http://localhost:4000/api/v1/health)
npm run dev:server

# Terminal 2: the website (http://localhost:3000)
npm run dev:client
```

Open http://localhost:3000/dashboard. The badge at the top right should say **Server connected**.

## Useful commands

| Command | What it does |
| --- | --- |
| `npm run dev:server` | Starts the API. |
| `npm run dev:client` | Starts the website. |
| `npm run typecheck` | Checks all the TypeScript code for mistakes. |
| `npm test` | Runs the automated tests. |
| `npm run lint` | Checks the website code style and common problems. |
| `npm run format` | Tidies the code formatting. |

## If something goes wrong

- **Badge says "Server not reachable":** the API is not running. Start it in a second terminal.
- **Badge says "Server up, database offline"** or the API log says it cannot connect to Atlas: your internet IP address probably changed. In Atlas open *Security, Network Access* and add your current IP, then restart the API.
- **Red underlines in the editor right after cloning:** run `npm install` first.

## Rules of this product

- Every customer who finished a service gets the same review request. We never ask only the happy ones (review gating) and we never offer rewards for reviews.
- Customers must have agreed to be texted, and they can always reply STOP.
- Replies and disputes are always approved by a person.
- Every database query is limited to the signed-in business (`orgId` comes from the login, never from the request).