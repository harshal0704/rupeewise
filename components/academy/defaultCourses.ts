export interface CourseLesson {
  title: string;
  duration?: string;
  content?: string;
  url?: string;
}

export interface CourseModule {
  id?: string;
  title: string;
  description?: string;
  icon?: string;
  color?: string;
  bg?: string;
  category?: string;
  lessons: CourseLesson[];
  progress: number;
  isCompleted: boolean;
  aiGenerated?: boolean;
  badge?: string;
}

export const DEFAULT_COURSES: Array<Omit<CourseModule, 'progress' | 'isCompleted'>> = [
  {
    title: 'Financial Basics',
    description: 'Learn the fundamentals of money, inflation, and compounding.',
    icon: 'BookOpen',
    color: 'text-amber-400',
    bg: 'bg-amber-500/10',
    category: 'Foundations',
    lessons: [
      {
        title: 'Understanding Inflation',
        duration: '5 min',
        content:
          '# Understanding Inflation\n\nInflation is the rate at which the general level of prices for goods and services is rising. As inflation rises, every rupee you own buys a smaller percentage of a good or service.\n\n### Why it matters\nIf your savings account gives you 4% interest, but inflation is 6%, your money is actually **losing** 2% of its purchasing power every year.\n\n### How to beat it\nYou must invest your money in assets that generate returns higher than the inflation rate, such as Equity (Stocks/Mutual Funds) or Real Estate.',
      },
      {
        title: 'Power of Compounding',
        duration: '8 min',
        content:
          '# The Power of Compounding\n\nCompounding is the process where the value of an investment increases because the earnings on an investment, both capital gains and interest, earn interest as time passes.\n\n### The Magic Formula\n`A = P(1 + r/n)^(nt)`\n\nAlbert Einstein reportedly called compound interest the "eighth wonder of the world". He who understands it, earns it; he who doesn\'t, pays it.\n\n### Example\nIf you invest ₹5,000 every month (SIP) at 12% annual return for 20 years, your total investment of ₹12 Lakhs will grow to approximately **₹50 Lakhs**!',
      },
      {
        title: 'Assets vs Liabilities',
        duration: '6 min',
        content:
          '# Assets vs Liabilities\n\nThe fundamental rule of getting rich is understanding the difference between an asset and a liability.\n\n### Simple Definition\n*   **Asset:** Puts money IN your pocket (e.g., Dividend-paying stocks, Rental property, Bonds).\n*   **Liability:** Takes money OUT of your pocket (e.g., Car loan, Credit card debt, Expensive gadgets).\n\n### The Golden Rule\nRich people acquire assets. The poor and middle class acquire liabilities that they *think* are assets.',
      },
    ],
  },
  {
    title: 'Mastering SIP',
    description: 'The ultimate guide to Systematic Investment Plans and wealth creation.',
    icon: 'BarChart2',
    color: 'text-blue-400',
    bg: 'bg-blue-500/10',
    category: 'Investing',
    lessons: [
      {
        title: 'What is a SIP?',
        duration: '5 min',
        content:
          '# What is a SIP?\n\nA Systematic Investment Plan (SIP) is a method of investing a fixed sum of money in a mutual fund scheme at regular intervals—monthly, quarterly, or semi-annually.\n\n### Benefits\n1.  **Disciplined Investing:** Automated savings.\n2.  **No Market Timing:** You don\'t need to guess when the market is low.\n3.  **Rupee Cost Averaging:** You buy more units when prices are low and fewer when they are high.',
      },
      {
        title: 'Lumpsum vs SIP',
        duration: '7 min',
        content:
          '# Lumpsum vs SIP\n\n### Lumpsum\nInvesting a large amount at once. Best when the market has crashed or is significantly undervalued.\n\n### SIP\nInvesting small amounts regularly. Best for long-term wealth creation and managing volatility.\n\n### The Winner?\nFor most salaried individuals, **SIP** is the superior strategy as it matches their income stream and reduces the emotional stress of market crashes.',
      },
      {
        title: 'Magic of Step-up SIP',
        duration: '10 min',
        content:
          '# The Magic of Step-up SIP\n\nA Step-up SIP is increasing your monthly investment by a fixed percentage or amount every year (e.g., increasing by 10% annually as your salary grows).\n\n### Impact\nIf you start a SIP of ₹10,000 for 20 years at 12%, you get **₹99 Lakhs**.\nIf you **Step-up** by just 10% every year, you get **₹1.5 Crores**!\n\nThat\'s the power of incremental growth.',
      },
    ],
  },
  {
    title: 'Mutual Fund Secrets',
    description: 'Everything you need to know about fund types, ratios, and picks.',
    icon: 'PieChart',
    color: 'text-purple-400',
    bg: 'bg-purple-500/10',
    category: 'Investing',
    lessons: [
      {
        title: 'Direct vs Regular Plans',
        duration: '8 min',
        content:
          '# Direct vs Regular Mutual Funds\n\n### Regular Plans\nYou invest through a broker/distributor. They get a commission from your investment every year.\n\n### Direct Plans\nYou invest directly with the AMC. No commission is paid to anyone.\n\n### The Cost\nDirect plans usually have a **1% lower** expense ratio. Over 20 years, this "small" 1% can save you **Lakhs of Rupees** in lost returns.',
      },
      {
        title: 'Expense Ratio & Exit Load',
        duration: '6 min',
        content:
          '# Fund Costs Explained\n\n### Expense Ratio\nThe annual fee the mutual fund charges to manage your money. Always look for funds with lower expense ratios (ideally < 1%).\n\n### Exit Load\nA fee charged if you sell your units before a certain period (usually 1 year). This is to discourage short-term trading.',
      },
      {
        title: 'Active vs Passive Funds',
        duration: '10 min',
        content:
          '# Active vs Passive Investing\n\n### Active Funds\nFund managers try to "beat the market" by picking specific stocks. High fees.\n\n### Passive (Index) Funds\nThe fund simply copies an index like Nifty 50. Low fees.\n\n### Which to choose?\nIn developed markets, passive wins. In India, many active funds still beat the index, but Index funds are becoming increasingly popular for their low cost and simplicity.',
      },
    ],
  },
  {
    title: 'Risk & Portfolio',
    description: 'Learn to balance your portfolio and manage market volatility.',
    icon: 'Shield',
    color: 'text-red-400',
    bg: 'bg-red-500/10',
    category: 'Risk',
    lessons: [
      {
        title: 'Asset Allocation',
        duration: '10 min',
        content:
          '# Asset Allocation\n\nAsset allocation is the most important decision you will make. It is the process of dividing your investments among different asset categories, such as stocks, bonds, and cash.\n\n### The 100-Age Rule\nA common rule of thumb is: `Equity % = 100 - your age`.\nIf you are 25, you should have 75% in equity. If you are 60, only 40%.\n\n### Why it works\nDifferent assets perform differently in various market conditions. When stocks are down, gold or bonds might be up, protecting your overall wealth.',
      },
      {
        title: 'Emergency Fund',
        duration: '5 min',
        content:
          '# The Emergency Fund\n\nBefore you invest a single rupee in the stock market, you MUST have an emergency fund.\n\n### How much?\nAt least **6 months** of your essential living expenses (Rent, Food, EMI, Insurance).\n\n### Where to keep it?\nIn a highly liquid place like a Savings Bank account or a Liquid Mutual Fund. It is not meant to earn high returns; it is meant to provide **Peace of Mind**.',
      },
      {
        title: 'Rebalancing',
        duration: '8 min',
        content:
          '# Portfolio Rebalancing\n\nOver time, some investments grow faster than others, changing your original asset allocation.\n\n### Example\nYou started with 50% Equity and 50% Debt. After a bull market, your Equity is now 70%.\n\n### The Action\nYou sell some equity and buy debt to bring it back to 50/50. This forces you to **Sell High and Buy Low** automatically!',
      },
    ],
  },
  {
    title: 'Market Psychology',
    description: 'Understand the emotional roller coaster of investing.',
    icon: 'Zap',
    color: 'text-purple-400',
    bg: 'bg-purple-500/10',
    category: 'Behaviour',
    lessons: [
      {
        title: 'Greed vs Fear',
        duration: '7 min',
        content:
          '# Greed vs Fear\n\nThe stock market is driven by two primary emotions.\n\n### Greed\nWhen prices are rising, everyone wants to buy. This pushes prices even higher, creating a bubble. People often buy at the top because of **FOMO** (Fear of Missing Out).\n\n### Fear\nWhen prices fall, panic sets in. People sell their good investments at low prices just to make the pain stop.\n\n### The Pro Tip\n"Be fearful when others are greedy, and greedy when others are fearful." — Warren Buffett',
      },
      {
        title: 'Loss Aversion',
        duration: '6 min',
        content:
          '# Loss Aversion\n\nPsychologically, the pain of losing ₹1,000 is **twice as powerful** as the joy of gaining ₹1,000.\n\n### Why it hurts\nThis bias often makes investors hold onto "losers" (falling stocks) for too long, hoping they will break even, while selling "winners" too early to lock in small gains.',
      },
    ],
  },
  {
    title: 'Investing 101',
    description: 'A beginner guide to stocks, mutual funds, and risk.',
    icon: 'TrendingUp',
    color: 'text-green-400',
    bg: 'bg-green-500/10',
    category: 'Investing',
    lessons: [
      {
        title: 'Stocks vs Mutual Funds',
        duration: '10 min',
        content:
          '# Stocks vs Mutual Funds\n\n### Direct Stocks\nBuying shares of a single company (e.g., Reliance, TCS).\n*   **Pros:** High return potential, full control.\n*   **Cons:** High risk, requires deep research and time.\n\n### Mutual Funds\nA pool of money from many investors managed by a professional fund manager.\n*   **Pros:** Built-in diversification, professionally managed, easy to start via SIP.\n*   **Cons:** Management fees (Expense Ratio), less control over specific stock picks.',
      },
      {
        title: 'Risk Management',
        duration: '7 min',
        content:
          '# Risk Management\n\nIn investing, risk and reward are directly correlated. Higher potential returns usually come with higher risk.\n\n### Types of Risk\n1.  **Market Risk:** The entire market goes down.\n2.  **Inflation Risk:** Your returns don\'t beat inflation.\n3.  **Liquidity Risk:** You can\'t sell your asset when you need cash.\n\n### How to manage it\n*   Never invest money you need in the short term (next 1-3 years) into the stock market.\n*   Maintain an Emergency Fund (6 months of living expenses) in a liquid asset like an FD or liquid mutual fund.',
      },
      {
        title: 'Diversification Strategy',
        duration: '12 min',
        content:
          '# Diversification\n\n"Don\'t put all your eggs in one basket."\n\nDiversification is a risk management strategy that mixes a wide variety of investments within a portfolio. A diversified portfolio contains a mix of distinct asset types and investment vehicles in an attempt at limiting exposure to any single asset or risk.\n\n### Asset Allocation in India\nA standard balanced portfolio might look like:\n*   **Equity (High Risk/High Reward):** 60%\n*   **Debt/FD/Bonds (Low Risk/Stable):** 30%\n*   **Gold (Hedge against inflation):** 10%',
      },
    ],
  },
];
