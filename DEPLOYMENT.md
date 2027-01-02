# Deployment guide

How to put Gossip online, update it, and fix it when a call does not connect.

Gossip has two parts, and both deploy from the `v1` branch:

| Part         | Host   | What it does                  |
| ------------ | ------ | ----------------------------- |
| Website      | Vercel | The pages people open         |
| Rooms server | Render | Connects people to each other |

`v1` is the live version and gets fixes only. New work for v2 goes through `dev`, `qa` and `main`, and does not reach the live site. If the hosts still deploy `main`, [switch them](#switch-the-live-branch) first.

Two rules:

- **Both parts must run the same commit.** Each rejects messages it does not know.
- **Deploy while nobody is in a call.** Restarting the rooms server ends every call, and old links stop working.

## Update the live site

Use this to fix something in v1 when everything is already set up.

1. Switch to the live version with `git switch v1`, and make the fix.
2. Check it:

   ```sh
   npm run check
   npm run build
   ```

   For changes to calls, also run the other suites under **Checks** in [DEVELOPMENT.md](DEVELOPMENT.md).

3. Commit it, and push it with `git push origin v1`.
4. Wait until Vercel and Render both show the new commit as live. If Render did not start by itself, choose **Manual Deploy → Deploy latest commit**.
5. Do the [check after every deploy](#check-after-every-deploy).
6. Merge `v1` into `dev`, so that v2 also gets the fix.

## Check after every deploy

1. The Render log shows **Gossip ready at …** and then **Relay ready**.
2. Open the main Vercel address and start a call. The link ends in `#` and six characters.
3. Join from a phone on another network, such as mobile data, and let it in.
4. Check video and sound both ways for a minute.

## Set up from the beginning

### 1. Website on Vercel

1. Choose **Add New → Project** and import the repository.
2. In the project settings, choose Node.js 24.x. Under **Environments → Production → Branch Tracking**, set the branch to `v1`. Then deploy.
3. Note the main address, such as `https://your-app.vercel.app`.

### 2. Relay on Metered

Some networks block direct calls. The relay carries those calls. The free plan allows 20 GB a month, which is roughly ten hours of video between two people.

1. Sign in at [dashboard.metered.ca](https://dashboard.metered.ca). Note the **app name**, the part before `.metered.live`.
2. Open **TURN Server → Credentials** and choose **Create Credential**. Leave any expiry empty.
3. On its row, choose **Get credential → Show API Key** and copy the key.

Do not use the username, the password or the account's **Secret Key**.

### 3. Rooms server on Render

1. Choose **New → Web Service** and connect the repository.
2. Fill in the form:

   | Field         | Value                                          |
   | ------------- | ---------------------------------------------- |
   | Language      | Node                                           |
   | Branch        | `v1`                                           |
   | Build command | `npm ci --include=dev && npm run build`        |
   | Start command | `npm start`                                    |
   | Instances     | One only, because calls are kept in its memory |

3. Add the variables:

   | Variable        | Value                                                                |
   | --------------- | -------------------------------------------------------------------- |
   | `APP_ORIGIN`    | The main Vercel address                                              |
   | `SIGNAL_ORIGIN` | This server's own address, such as `https://your-rooms.onrender.com` |
   | `BIND_HOST`     | `0.0.0.0`                                                            |
   | `TURN_APP`      | The Metered app name                                                 |
   | `TURN_API_KEY`  | The credential's API key                                             |
   | `ROOM_MINUTES`  | Optional. Longest call in minutes, such as `180`. Default 60         |

4. Deploy, and compare the address at the top of the page with `SIGNAL_ORIGIN`. Render adds letters when a name is taken.

Write addresses with `https://` and without a slash at the end. Do not add `PORT`, because Render sets it. Set both `TURN_` values or neither, or the server will not start.

Another host works too, if it offers HTTPS and WebSockets. Its proxy must overwrite `X-Forwarded-Proto`, add the real client address last in `X-Forwarded-For`, and be the only way in.

### 4. Connect the website

1. On Vercel, open **Settings → Environment Variables**.
2. Add `SIGNAL_ORIGIN` for **Production**, with the same value as on Render. The website needs no other variable. Never set `APP_ORIGIN` there.
3. Deploy again, because a new variable only applies to new deployments.
4. Do the [check after every deploy](#check-after-every-deploy).

## When something is wrong

**On the screen**

| Message                                                    | Likely cause and fix                                                                                               |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **Can’t connect** or **Try another network**               | No direct path, and no working relay. Check the **Relay** line in the log and the usage on Metered                 |
| **Getting things ready**, then **Couldn’t start the call** | The website cannot reach the rooms server. Check that it runs, and that `APP_ORIGIN` is exactly the address in use |
| **This call isn’t available**                              | The call is gone, often after a restart, or the two parts run different commits. Start a new call                  |
| A very long link                                           | `SIGNAL_ORIGIN` is missing on Vercel, or this is a preview address. Use the main address                           |

**In the Render log**

| Line                                                      | Fix                                                                                           |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **Relay ready**                                           | None. Metered accepted the key                                                                |
| **Relay not set up**                                      | Add `TURN_APP` and `TURN_API_KEY`                                                             |
| **Relay unavailable: status 4…**                          | Wrong app name or key                                                                         |
| **Relay unavailable: TURN_APP must be the app name only** | Remove `https://` and `.metered.live`                                                         |
| **Relay unavailable**, any other reason                   | Metered did not give a usable answer. Calls still work directly. Restart later to check again |
| **Use an exact HTTPS origin…**                            | Correct `APP_ORIGIN` or `SIGNAL_ORIGIN`: `https://`, no path, no slash at the end             |
| **Set TURN_APP and TURN_API_KEY together**                | One of the two is missing                                                                     |
| No **Relay** line                                         | The server runs older code. Deploy the latest commit                                          |

## Go back to an earlier version

Undo the change on GitHub with a revert on `v1`. Both parts then deploy the same commit again. If you use the rollback buttons on Vercel and Render instead, choose the same commit on both.

## Switch the live branch

Do this once to move from `main` to `v1`, and again when v2 is ready.

1. For a new version, create its branch from `main`, such as `v2`. Check it first as described under **Checks** in [DEVELOPMENT.md](DEVELOPMENT.md).
2. On Render, change the branch in the service's **Settings**.
3. On Vercel, open the project's **Settings → Environments → Production → Branch Tracking**, enter the branch and save. This applies from the next push. To go live without one, open **Deployments**, find the newest one from that branch, and choose **⋯ → Promote to Production**.
4. Check that both show the same commit, then do the [check after every deploy](#check-after-every-deploy).

Keep the old branch. To go back, switch both hosts to it again.

**Trying v2 online before that** needs its own Vercel project and its own Render service, with their own `APP_ORIGIN` and `SIGNAL_ORIGIN`. One rooms server accepts one website only, and free Render services share a monthly allowance of hours.

## Other changes

- **New website address:** update `APP_ORIGIN` on Render. Calls fail until it matches.
- **New rooms server address:** update `SIGNAL_ORIGIN` on both, then deploy the website again.
- **Leaked relay key:** delete the credential on Metered, create a new one, and update `TURN_API_KEY` on Render.
- **Sleeping server:** Render's free plan sleeps after 15 minutes without visits. The first person then waits about a minute.

Keep keys only on Render. Never put them in the code, a commit or a chat.
