export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { code, redirectUri } = req.body || {};
    if (!code || !redirectUri) {
      return res.status(400).json({ error: "Missing code or redirectUri" });
    }

    const clientId = process.env.DISCORD_CLIENT_ID;
    const clientSecret = process.env.DISCORD_CLIENT_SECRET;
    const botToken = process.env.DISCORD_BOT_TOKEN;

    if (!clientId || !clientSecret) {
      return res.status(500).json({
        error: "Faltan DISCORD_CLIENT_ID o DISCORD_CLIENT_SECRET en Vercel"
      });
    }

    // 1. Intercambiar code por access_token
    const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri
      })
    });

    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.access_token) {
      return res.status(401).json({
        error: tokenData.error_description || "Token inválido de Discord"
      });
    }

    // 2. Obtener datos del usuario
    const userRes = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });

    const userData = await userRes.json();
    if (!userRes.ok || !userData.id) {
      return res.status(401).json({ error: "No se pudo obtener el usuario" });
    }

    // 3. Obtener servidores del usuario
    const guildsRes = await fetch("https://discord.com/api/users/@me/guilds", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });

    const guilds = await guildsRes.json();
    const REQUIRED_GUILD_ID = "1545539307115389090"; // WxnAd | Scripts

    // 4. Verificar si está en el servidor
    const inServer = Array.isArray(guilds) && guilds.some(g => String(g.id) === REQUIRED_GUILD_ID);

    // 5. Obtener roles del miembro en el servidor (requiere DISCORD_BOT_TOKEN)
    let roles = [];
    let role = "";
    let highestRole = "";

    if (inServer && botToken) {
      try {
        const memberRes = await fetch(
          `https://discord.com/api/guilds/${REQUIRED_GUILD_ID}/members/${userData.id}`,
          { headers: { Authorization: `Bot ${botToken}` } }
        );

        if (memberRes.ok) {
          const memberData = await memberRes.json();
          const memberRoleIds = Array.isArray(memberData.roles) ? memberData.roles : [];

          const rolesRes = await fetch(
            `https://discord.com/api/guilds/${REQUIRED_GUILD_ID}/roles`,
            { headers: { Authorization: `Bot ${botToken}` } }
          );

          if (rolesRes.ok) {
            const guildRoles = await rolesRes.json();
            if (Array.isArray(guildRoles)) {
              const roleMap = new Map(
                guildRoles.map(r => [String(r.id), r])
              );

              const resolved = memberRoleIds
                .map(id => roleMap.get(String(id)))
                .filter(Boolean)
                .filter(r => r.name !== "@everyone")
                .sort((a, b) => (b.position || 0) - (a.position || 0));

              roles = resolved.map(r => r.name);
              highestRole = roles[0] || "";
              role = highestRole;
            }
          }
        }
      } catch (e) {
        // Si falla la lectura de roles, no bloqueamos el login
        console.error("Error obteniendo roles:", e);
      }
    }

    // 6. Devolver usuario + inServer + rol
    return res.status(200).json({
      id: userData.id,
      username: userData.username,
      global_name: userData.global_name,
      avatar: userData.avatar,
      discriminator: userData.discriminator,
      inServer: inServer,
      role: role,
      roles: roles,
      highestRole: highestRole
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Error interno" });
  }
}
