import { defineConfig } from 'vitepress'
import mathjax3 from 'markdown-it-mathjax3'
import researchData from './data/security-notes.json'

const researchSidebar = [
  { text: '智能体安全', items: [{ text: '研究笔记目录', link: '/ai/security/' }] },
  {
    text: '论文精读',
    items: researchData.notes.map((note) => ({
      text: note.subtitle || note.title,
      link: note.url
    }))
  },
  { text: '继续阅读', items: [{ text: 'AI 与 Agent 学习笔记', link: '/ai/introduce' }] }
]

export default defineConfig({
  title: "JZH的学习日志",
  description: "CTF | 嵌入式 | Agent学习笔记",
  lang: 'zh-CN',
  srcExclude: ['scripts/**', 'RESEARCH-PUBLISHING.md'],
  
  themeConfig: {
    // 1. 顶部导航栏：可以一键切换大板块
    nav: [
      { text: '首页', link: '/' },
      { text: '智能体安全', link: '/ai/security/' },
      { text: 'CTF攻防学习笔记', link: '/ctf/introduce' },
      { text: '嵌入式学习笔记', link: '/embed/introduce' },
      { text: 'Agent学习笔记', link: '/ai/introduce' }
    ],

    // 2. 左侧侧边栏：让每个板块下面都可以无限细分小专题
    sidebar: {
      '/ai/security/': researchSidebar,
      '/': [
      {
        text: '🚩 CTF攻防之路',
        collapsed: false, // 是否默认展开
        items: [
          {
          text: '📁 PWN学习笔记',
          collapsed: true, 
          items: [
            {
              text: '🔽 题解',
              collapsed: false, // 展开里面的三级菜单
              items: [
                { text: '题解1', link: '/ctf/' },
                { text: '题解2', link: '/ctf/' }
              ]
            }

              ]
          },

          {
          text: '📁 加密算法',
          collapsed: true, 
          items: [
            {
              text: '🔽 国密算法',
              collapsed: false, // 展开里面的三级菜单
              items: [
                { text: 'SM2', link: '/ctf/SM2' },
                { text: 'SM3', link: '/ctf/SM3' },
                { text: 'SM4', link: '/ctf/SM4' },
                { text: 'SM9', link: '/ctf/SM9' },
                { text: 'ZUC', link: '/ctf/ZUC' }
              ]
            }

              ]
          },

          {
          text: '📁 复习',
          collapsed: true, 
          items: [
            {
              text: '🔽 研一下',
              collapsed: false, // 展开里面的三级菜单
              items: [
                { text: '网络安全', link: '/ctf/网络安全复习' }
              ]
            }

              ]
          },

        ]
      },
      {
        text: '🤖 嵌入式学习笔记',
        collapsed: false,
        items: [
          {
          text: '📁 嵌入式学习笔记',
          collapsed: true, 
          items: [
            {
              text: '🔽 Stm32',
              collapsed: false, // 展开里面的三级菜单
              items: [
                { text: 'GPIO', link: '/embed/GPIO' },
                { text: '通信协议', link: '/embed/Stm32-通信协议' },
                { text: 'ADC', link: '/embed/ADC通道' },
                { text: '定时器', link: '/embed/定时器' },
                { text: '中断', link: '/embed/中断' },
              ]
            },

            {
              text: '🔽 Linux',
              collapsed: false, // 展开里面的三级菜单
              items: [
                { text: '字符设备', link: '/embed' },
                { text: '块设备', link: '/embed' }
              ]
            },

            {
              text: '🔽 嵌入式八股文',
              collapsed: false, // 展开里面的三级菜单
              items: [
                { text: '运算符', link: '/embed/运算符' },
                { text: '关键字', link: '/embed/关键字' },
                { text: '函数', link: '/embed/函数' },
                { text: '预处理', link: '/embed/预处理' },
                { text: '指针和数组', link: '/embed/指针和数组' },
                { text: '字符串函数', link: '/embed/字符串函数' },
                { text: '操作系统', link: '/embed/操作系统' },
                { text: '网络编程', link: '/embed/网络编程' },
                { text: '内存', link: '/embed/内存篇' },
                { text: '通信协议', link: '/embed/通信协议' },
                { text: '硬件', link: '/embed/硬件' }
              ]
            }
              ]
          }
        ]
      },
      {
        text: '🧠 AI 与 Agent',
        collapsed: false,
        items: [
          {
          text: '📁 Agent学习笔记',
          collapsed: true, 
          items: [
            {
              text: '🔽 openclaw',
              collapsed: false, // 展开里面的三级菜单
              items: [
                { text: 'src学习', link: '/ai/openclaw_src_cli' },
                { text: 'hhh', link: '/ai/' }
              ]
            },

            {
              text: '🔽 论文笔记',
              collapsed: false, // 展开里面的三级菜单
              items: [
                { text: '智能体安全研究', link: '/ai/security/' },
                { text: '基于llm的智能体安全', link: '/ai/llm-Agent' },
              ]
            }

              ]
          }

        ]
      }
      ]
    },

    outline: { level: [2, 3], label: '本页目录' },
    docFooter: { prev: '上一篇', next: '下一篇' },
    returnToTopLabel: '返回顶部',
    sidebarMenuLabel: '目录',
    darkModeSwitchLabel: '切换主题',
    search: {
      provider: 'local',
      options: {
        detailedView: true,
        miniSearch: {
          options: {
            // Index Chinese characters alongside English terms so Chinese
            // phrases inside paragraphs remain searchable without spaces.
            tokenize: (text: string) => text.toLowerCase().match(/[\p{Script=Han}]|[\p{Script=Latin}\p{N}_]+/gu) || []
          },
          searchOptions: { combineWith: 'AND', prefix: true, fuzzy: false }
        },
        translations: {
          button: { buttonText: '搜索笔记', buttonAriaLabel: '搜索全部笔记' },
          modal: {
            noResultsText: '没有找到相关笔记',
            resetButtonTitle: '清空搜索',
            backButtonTitle: '返回',
            displayDetails: '显示详细内容',
            footer: { selectText: '打开', navigateText: '切换', closeText: '关闭' }
          }
        }
      }
    },

    socialLinks: [
      { icon: 'github', link: 'https://github.com' }
    ]
  },

  markdown: {
    config: (md) => {
      md.use(mathjax3)
    }
  }
})
