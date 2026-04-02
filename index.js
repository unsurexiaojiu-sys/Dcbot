require("dotenv").config();

const axios = require("axios");

const {
  Client,
  GatewayIntentBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");

const TOKEN = process.env.DISCORD_BOT_TOKEN;
const CHANNEL_ID = process.env.CHANNEL_ID;
const SERVER_ID = process.env.SERVER_ID;

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
});

let messageId = null;
let lastPlayerCount = null;
let lastStatus = null;
let playerDiff = 0;

let playerHistory = [];
const MAX_HISTORY = 30;

// 🔍 서버 정보
async function getServerInfo() {
  try {
    const res = await axios.get(
      `https://api.battlemetrics.com/servers/${SERVER_ID}`
    );

    const attr = res.data.data.attributes;

    return {
      players: `${attr.players}/${attr.maxPlayers}`,
      status: attr.status,
      ping: attr.details?.ping || 0,
    };
  } catch (err) {
    console.error("API 오류:", err.message);
    return {
      players: "0/0",
      status: "offline",
      ping: 0,
    };
  }
}

// 🧑 플레이어 상태
function getPlayerStatus(current) {
  return current > 0
    ? "🟢 Player On Server"
    : "⚫ No Online Player";
}

// 🧠 평균
function getAveragePlayers() {
  if (playerHistory.length === 0) return 0;
  const sum = playerHistory.reduce((a, b) => a + b, 0);
  return (sum / playerHistory.length).toFixed(1);
}

// 📈 그래프 (색상 변화)
function generateChart() {
  if (playerHistory.length === 0) playerHistory.push(0);

  let color = "gray";
  if (playerDiff > 0) color = "lime";
  else if (playerDiff < 0) color = "red";

  const config = {
    type: "line",
    data: {
      labels: playerHistory.map((_, i) => `${i + 1}m`),
      datasets: [
        {
          label: "Players",
          data: playerHistory,
          fill: true,
          tension: 0.3,
          borderColor: color,
          backgroundColor: color,
        },
      ],
    },
  };

  return `https://quickchart.io/chart?c=${encodeURIComponent(
    JSON.stringify(config)
  )}&backgroundColor=black`;
}

// 🎨 임베드
function createEmbed(data, chartUrl) {
  const [current, max] = data.players.split("/").map(Number);
  const percentage = max ? Math.round((current / max) * 100) : 0;

  const now = Math.floor(Date.now() / 1000);

  let diffText = "➖ 변동 없음";
  if (playerDiff > 0) diffText = `📈 +${playerDiff}`;
  else if (playerDiff < 0) diffText = `📉 ${playerDiff}`;

  let spikeText = "";
  if (playerDiff >= 5) spikeText = "🟡 급증 감지!";
  if (playerDiff <= -5) spikeText = "🔻 급감 감지!";

  const avg = getAveragePlayers();

  return new EmbedBuilder()
    .setTitle("🦖 ARK Survival Server")
    .addFields(
      {
        name: "👥 Players",
        value: `\`\`\`\n${current}/${max} (${percentage}%)\n${diffText}\n${spikeText}\n\`\`\``,
      },
      {
        name: "🧠 Avg Players",
        value: `\`\`\`\n${avg}명\n\`\`\``,
        inline: true,
      },
      {
        name: "🧑 Player Status",
        value: `\`\`\`\n${getPlayerStatus(current)}\n\`\`\``,
        inline: true,
      },
      {
        name: "📡 Status",
        value: `\`\`\`\n${
          data.status === "online" ? "🟢 Online" : "🔴 Offline"
        }\n\`\`\``,
        inline: true,
      },
      {
        name: "📶 Ping",
        value: `\`\`\`\n${data.ping} ms\n\`\`\``,
        inline: true,
      },
      {
        name: "⏱ Last Update",
        value: `<t:${now}:R>`,
        inline: true,
      }
    )
    .setColor(data.status === "online" ? 0x57f287 : 0xed4245)
    .setImage(chartUrl)
    .setFooter({ text: new Date().toLocaleString() })
    .setTimestamp();
}

// 🔘 버튼
function createButtons() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("refresh")
      .setLabel("새로고침")
      .setStyle(ButtonStyle.Primary)
  );
}

// 🔄 업데이트
async function updateMessage(channel) {
  const data = await getServerInfo();

  const current = parseInt(data.players.split("/")[0]);
  const status = data.status;

  playerHistory.push(current);
  if (playerHistory.length > MAX_HISTORY) playerHistory.shift();

  if (lastPlayerCount !== null) {
    playerDiff = current - lastPlayerCount;
  } else {
    playerDiff = 0;
  }

  lastPlayerCount = current;
  lastStatus = status;

  const embed = createEmbed(data, generateChart());

  const msg = await channel.messages.fetch(messageId);
  await msg.edit({
    embeds: [embed],
    components: [createButtons()],
  });
}

// 🚀 실행
client.once("ready", async () => {
  console.log(`로그인됨: ${client.user.tag}`);

  const channel = await client.channels.fetch(CHANNEL_ID);

  const data = await getServerInfo();
  const current = parseInt(data.players.split("/")[0]);

  lastPlayerCount = current;
  lastStatus = data.status;
  playerHistory.push(current);

  const msg = await channel.send({
    embeds: [createEmbed(data, generateChart())],
    components: [createButtons()],
  });

  messageId = msg.id;

  setInterval(() => updateMessage(channel), 60000);
});

// 🔘 버튼
client.on("interactionCreate", async (interaction) => {
  if (!interaction.isButton()) return;

  if (interaction.customId === "refresh") {
    await interaction.reply({
      content: "🔄 새로고침 중...",
      ephemeral: true,
    });

    const channel = await client.channels.fetch(CHANNEL_ID);
    await updateMessage(channel);
  }
});

client.login(TOKEN);
