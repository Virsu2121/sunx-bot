const { Client, GatewayIntentBits, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits, ChannelType, EmbedBuilder } = require('discord.js');
const express = require('express');
const cors = require('cors');
const fs = require('fs');
require('dotenv').config();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.MessageContent,
  ]
});

const app = express();
app.use(cors());
app.use(express.json({ limit: '20mb' }));

// ===== CHARGEMENT CONFIG DEPUIS FICHIER =====
const CONFIG_FILE = './config.json';

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    }
  } catch (e) { console.error('Erreur lecture config:', e.message); }
  return {};
}

function saveConfig(data) {
  try {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(data, null, 2));
  } catch (e) { console.error('Erreur sauvegarde config:', e.message); }
}

const savedConfig = loadConfig();

let botConfig = {
  channelId: null,
  categoryId: null,
  staffRoleId: null,
  message: "Clique sur le bouton ci-dessous pour ouvrir un ticket !",
  buttonText: "📩 Ouvrir un ticket",
  ...savedConfig.botConfig
};

let welcomeConfig = {
  enabled: false,
  channelId: null,
  autoRoleId: null,
  message: "🎉 Bienvenue {user} 🎉 !",
  mention: true,
  borderColor: "#ff8c00",
  ...savedConfig.welcomeConfig
};

let goodbyeConfig = {
  enabled: false,
  channelId: null,
  message: "Au revoir **{username}** ! On espère te revoir bientôt... 👋",
  ...savedConfig.goodbyeConfig
};

function persistConfig() {
  saveConfig({ botConfig, welcomeConfig, goodbyeConfig });
}

// ===== GUILD DATA =====
app.get('/api/guild-data', (req, res) => {
  const guild = client.guilds.cache.first();
  if (!guild) return res.json({ error: 'Bot pas encore dans un serveur' });
  const channels = guild.channels.cache.filter(c => c.type === ChannelType.GuildText).map(c => ({ id: c.id, name: c.name }));
  const categories = guild.channels.cache.filter(c => c.type === ChannelType.GuildCategory).map(c => ({ id: c.id, name: c.name }));
  const roles = guild.roles.cache.filter(r => r.name !== '@everyone').map(r => ({ id: r.id, name: r.name }));
  res.json({ channels, categories, roles, guildName: guild.name, memberCount: guild.memberCount });
});

// ===== CONFIG =====
app.get('/api/config', (req, res) => res.json(botConfig));
app.post('/api/config', (req, res) => {
  botConfig = { ...botConfig, ...req.body };
  persistConfig();
  res.json({ success: true });
});

// ===== WELCOME =====
app.get('/api/welcome/config', (req, res) => res.json(welcomeConfig));
app.post('/api/welcome/config', (req, res) => {
  welcomeConfig = { ...welcomeConfig, ...req.body };
  persistConfig();
  console.log('✅ Config bienvenue sauvegardée:', welcomeConfig);
  res.json({ success: true });
});

// ===== GOODBYE =====
app.get('/api/goodbye/config', (req, res) => res.json(goodbyeConfig));
app.post('/api/goodbye/config', (req, res) => {
  goodbyeConfig = { ...goodbyeConfig, ...req.body };
  persistConfig();
  res.json({ success: true });
});

// ===== AVATAR =====
app.post('/api/update-avatar', async (req, res) => {
  const { avatar } = req.body;
  if (!avatar) return res.json({ error: 'Aucune image fournie' });
  try { await client.user.setAvatar(avatar); res.json({ success: true }); }
  catch (e) { res.json({ error: e.message }); }
});

// ===== BANNER =====
app.post('/api/update-banner', async (req, res) => {
  const { banner } = req.body;
  if (!banner) return res.json({ error: 'Aucune image fournie' });
  try { await client.rest.patch('/users/@me', { body: { banner } }); res.json({ success: true }); }
  catch (e) { res.json({ error: e.message }); }
});

// ===== USERNAME =====
app.post('/api/update-username', async (req, res) => {
  const { username } = req.body;
  if (!username) return res.json({ error: 'Aucun pseudo fourni' });
  try { await client.user.setUsername(username); res.json({ success: true }); }
  catch (e) { res.json({ error: e.message }); }
});

// ===== SEND TICKET MESSAGE =====
app.post('/api/send-ticket-message', async (req, res) => {
  if (!botConfig.channelId) return res.json({ error: 'Aucun salon configuré' });
  const channel = client.channels.cache.get(botConfig.channelId);
  if (!channel) return res.json({ error: 'Salon introuvable' });
  const embed = new EmbedBuilder()
    .setTitle('🎫 Support — Tickets')
    .setDescription(botConfig.message)
    .setColor(0x7c6dfa)
    .setFooter({ text: 'SunX Panel' });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('open_ticket').setLabel(botConfig.buttonText).setStyle(ButtonStyle.Primary)
  );
  try { await channel.send({ embeds: [embed], components: [row] }); res.json({ success: true }); }
  catch (e) { res.json({ error: e.message }); }
});

// ===== GIVEAWAY =====
const giveaways = new Map();

app.post('/api/giveaway/start', async (req, res) => {
  const { channelId, prize, duration, winners, description, color, roleId } = req.body;
  const channel = client.channels.cache.get(channelId);
  if (!channel) return res.json({ error: 'Salon introuvable' });
  const endTime = Date.now() + duration;
  const endDate = new Date(endTime).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const colorHex = parseInt((color || '#ffd700').replace('#', ''), 16);
  const embed = new EmbedBuilder()
    .setTitle('🎉 GIVEAWAY 🎉')
    .setDescription(description || 'Réagis avec 🎉 pour participer !')
    .setColor(colorHex)
    .addFields(
      { name: '🎁 Prix', value: `**${prize}**`, inline: true },
      { name: '🏆 Gagnants', value: `**${winners}**`, inline: true },
      { name: '👥 Requis', value: roleId ? `<@&${roleId}>` : 'Tout le monde', inline: true }
    )
    .setFooter({ text: `Se termine le ${endDate}` })
    .setTimestamp(endTime);
  try {
    const msg = await channel.send({ embeds: [embed] });
    await msg.react('🎉');
    const timeout = setTimeout(() => finishGiveaway(msg, winners, prize, channel), duration);
    giveaways.set(msg.id, { msg, winners, prize, channel, timeout });
    res.json({ success: true, messageId: msg.id });
  } catch (e) { res.json({ error: e.message }); }
});

app.post('/api/giveaway/end', async (req, res) => {
  const { messageId, channelId, winners } = req.body;
  const channel = client.channels.cache.get(channelId);
  if (!channel) return res.json({ error: 'Salon introuvable' });
  try {
    const msg = await channel.messages.fetch(messageId);
    if (giveaways.has(messageId)) { clearTimeout(giveaways.get(messageId).timeout); giveaways.delete(messageId); }
    await finishGiveaway(msg, winners, '(terminé manuellement)', channel);
    res.json({ success: true });
  } catch (e) { res.json({ error: e.message }); }
});

async function finishGiveaway(msg, winnersCount, prize, channel) {
  try {
    const reaction = msg.reactions.cache.get('🎉');
    if (!reaction) { await channel.send('❌ Personne n\'a participé !'); return; }
    const users = await reaction.users.fetch();
    const participants = users.filter(u => !u.bot).map(u => u);
    if (!participants.length) { await channel.send('❌ Personne n\'a participé !'); return; }
    const winners = [];
    const pool = [...participants];
    for (let i = 0; i < Math.min(winnersCount, pool.length); i++) {
      const idx = Math.floor(Math.random() * pool.length);
      winners.push(pool.splice(idx, 1)[0]);
    }
    const winnersMention = winners.map(w => `<@${w.id}>`).join(', ');
    await channel.send({
      content: `🎉 Félicitations ${winnersMention} ! Vous avez gagné **${prize}** !`,
      embeds: [new EmbedBuilder()
        .setTitle('🏆 Giveaway terminé !')
        .setDescription(`Gagnants : ${winnersMention}\n🎁 Prix : **${prize}**`)
        .setColor(0xffd700).setTimestamp()]
    });
    giveaways.delete(msg.id);
  } catch (e) { console.error('Erreur fin giveaway:', e.message); }
}

// ===== BIENVENUE =====
client.on('guildMemberAdd', async member => {
  if (!welcomeConfig.enabled || !welcomeConfig.channelId) return;
  const channel = member.guild.channels.cache.get(welcomeConfig.channelId);
  if (!channel) return;
  try {
    const borderColor = parseInt((welcomeConfig.borderColor || '#ff8c00').replace('#', ''), 16);
    const embed = new EmbedBuilder()
      .setColor(borderColor)
      .setAuthor({ name: 'Ho ! Un nouveau membre !', iconURL: member.guild.iconURL() })
      .setDescription(`🎉 Bienvenue **${member.user.username}** 🎉 !`)
      .setThumbnail(member.user.displayAvatarURL({ extension: 'png', size: 256 }))
      .addFields(
        { name: 'Membre', value: `#${member.guild.memberCount}`, inline: true },
        { name: 'Serveur', value: member.guild.name, inline: true }
      )
      .setFooter({ text: member.guild.name, iconURL: member.guild.iconURL() })
      .setTimestamp();

    const msg = welcomeConfig.message
      .replace('{user}', `<@${member.id}>`)
      .replace('{username}', member.user.username)
      .replace('{server}', member.guild.name)
      .replace('{count}', member.guild.memberCount);

    await channel.send({ content: welcomeConfig.mention ? `<@${member.id}>` : msg, embeds: [embed] });

    if (welcomeConfig.autoRoleId) {
      const role = member.guild.roles.cache.get(welcomeConfig.autoRoleId);
      if (role) await member.roles.add(role).catch(console.error);
    }
  } catch (e) { console.error('Erreur bienvenue:', e.message); }
});

// ===== AU REVOIR =====
client.on('guildMemberRemove', async member => {
  if (!goodbyeConfig.enabled || !goodbyeConfig.channelId) return;
  const channel = member.guild.channels.cache.get(goodbyeConfig.channelId);
  if (!channel) return;
  const msg = goodbyeConfig.message
    .replace('{username}', member.user.username)
    .replace('{server}', member.guild.name)
    .replace('{count}', member.guild.memberCount);
  try { await channel.send(msg); } catch (e) { console.error('Erreur au revoir:', e.message); }
});

// ===== TICKETS =====
client.on('interactionCreate', async interaction => {
  if (!interaction.isButton()) return;

  if (interaction.customId === 'open_ticket') {
    const guild = interaction.guild, member = interaction.member;
    const existing = guild.channels.cache.find(c =>
      c.name === `ticket-${member.user.username.toLowerCase().replace(/[^a-z0-9]/g, '')}` &&
      c.parentId === botConfig.categoryId
    );
    if (existing) return interaction.reply({ content: `❌ Tu as déjà un ticket : <#${existing.id}>`, ephemeral: true });
    try {
      const perms = [
        { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: member.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
      ];
      if (botConfig.staffRoleId) perms.push({
        id: botConfig.staffRoleId,
        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory]
      });
      const ch = await guild.channels.create({
        name: `ticket-${member.user.username.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
        type: ChannelType.GuildText,
        parent: botConfig.categoryId || null,
        permissionOverwrites: perms,
      });
      const embed = new EmbedBuilder()
        .setTitle(`🎫 Ticket de ${member.user.username}`)
        .setDescription(`Bonjour <@${member.id}> !\n\nUn membre du staff va te répondre dès que possible.\nClique sur **Fermer** quand ton problème est résolu.`)
        .setColor(0x7c6dfa).setTimestamp();
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('close_ticket').setLabel('🔒 Fermer le ticket').setStyle(ButtonStyle.Danger)
      );
      await ch.send({
        content: botConfig.staffRoleId ? `<@&${botConfig.staffRoleId}>` : '',
        embeds: [embed],
        components: [row]
      });
      await interaction.reply({ content: `✅ Ticket créé : <#${ch.id}>`, ephemeral: true });
    } catch (e) {
      await interaction.reply({ content: '❌ Erreur création ticket.', ephemeral: true });
    }
  }

  if (interaction.customId === 'close_ticket') {
    await interaction.reply({ content: '🔒 Fermeture dans 5 secondes...' });
    setTimeout(async () => { try { await interaction.channel.delete(); } catch (e) {} }, 5000);
  }
});

// ===== BOT READY =====
client.once('ready', async () => {
  console.log(`✅ Bot connecté : ${client.user.tag}`);
  console.log(`🌐 API sur http://localhost:3000`);
  console.log(`📋 Config chargée:`, JSON.stringify({ welcomeEnabled: welcomeConfig.enabled, welcomeChannel: welcomeConfig.channelId }));
  try {
    if (fs.existsSync('./style.json')) {
      const style = JSON.parse(fs.readFileSync('./style.json', 'utf8'));
      if (style.avatar) { await client.user.setAvatar(style.avatar); console.log('🖼️  Avatar appliqué'); }
      if (style.banner) { await client.rest.patch('/users/@me', { body: { banner: style.banner } }); console.log('🎨 Bannière appliquée'); }
    }
  } catch (e) { console.error('❌ Erreur style.json :', e.message); }
});

app.listen(3000, () => console.log('🌐 API démarrée sur le port 3000'));
client.login(process.env.TOKEN);