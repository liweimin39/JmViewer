import {
    applyCustomTheme,
    clearCustomThemeVars,
    findCustomTheme,
    loadCustomThemes,
    newCustomThemeId,
    normalizeCustomName,
    saveCustomThemes,
} from '@/utils/customTheme.js'

// 全部内置主题（类名约定为 `${值}-theme`，定义在 src/styles/theme.css）
const THEME_VALUES = ['pink', 'blue', 'green', 'purple', 'gray', 'dark', 'orange', 'deep-orange']

// 漫画图片加载方式：
// - direct：原实现，Image 直链 + crossOrigin + canvas.toDataURL
// - blob：fetch 取字节 → Blob → objectURL 渲染，再解密
const IMG_LOAD_MODES = ['direct', 'blob']

// 阅读相关设置（取值与默认值照搬原项目 Jmcomic-webUI）
const ROOT_MARGINS = ['0px', '50px', '100px', '200px', '500px', '1000px', '2000px']
const IMAGE_WIDTHS = ['50', '55', '60', '65', '70', '75', '80', '85', '90', '95', '100']
const SWITCH_VALUES = ['off', 'on']

// 自由文本设置项（代理地址 / 密钥），不走枚举校验
const TEXT_KEYS = ['api_proxy_url', 'api_proxy_key']
const MAX_TEXT_LENGTH = 512

/** 是否为自定义主题标识（custom:<id>） */
function isCustomTheme(value) {
    return typeof value === 'string' && value.startsWith('custom:')
}

/** 同步移动端状态栏颜色 */
function syncThemeColor() {
    const meta = document.getElementById('theme-color-meta')
    if (!meta) return
    const bg = getComputedStyle(document.documentElement)
        .getPropertyValue('--theme-primary-light')
        .trim()
    if (bg) meta.setAttribute('content', bg)
}

/**
 * 把主题应用到 <html>：先摘掉所有内置主题类，再按类型挂类或写内联变量。
 * @param {string} theme 内置主题标识或 custom:<id>
 */
function applyTheme(theme) {
    const el = document.documentElement
    el.classList.remove(...THEME_VALUES.map((value) => `${value}-theme`))

    if (isCustomTheme(theme)) {
        const custom = findCustomTheme(theme.slice(7))
        if (custom) {
            applyCustomTheme(custom.colors)
            syncThemeColor()
            return
        }
        theme = 'pink'
    }

    clearCustomThemeVars()
    el.classList.add(`${theme}-theme`)
    syncThemeColor()
}

class Setting{
    #settingValues={
        using_imgserver_index:["0","1","2","3","4","5"],
        app_theme:THEME_VALUES,
        img_load_mode:IMG_LOAD_MODES,
        root_margin:ROOT_MARGINS,
        reader_image_width:IMAGE_WIDTHS,
        reader_is_horizontal:SWITCH_VALUES,
        auto_fullscreen_reader:SWITCH_VALUES,
        api_proxy_enabled:SWITCH_VALUES
    }

    // 自由文本设置的键名（代理地址 / 密钥）
    #textKeys=TEXT_KEYS

    #options={
        using_imgserver_index:"0",
        app_theme:"pink",
        img_load_mode:"direct",
        root_margin:"200px",
        reader_image_width:"100",
        reader_is_horizontal:"off",
        auto_fullscreen_reader:"off",
        api_proxy_enabled:"off",
        api_proxy_url:"",
        api_proxy_key:""
    }
    constructor(){

    }
    init(){
        for(let key in this.#settingValues){
            if(key==='app_theme')continue
            let value=localStorage.getItem(key)
            if(value===null)continue
            if(this.#settingValues[key].includes(value)){
                this.#options[key]=value
            }else{
                localStorage.setItem(key,this.#options[key])
            }
        }
        for(const key of this.#textKeys){
            const value=localStorage.getItem(key)
            if(value!==null)this.#options[key]=value.trim().slice(0,MAX_TEXT_LENGTH)
        }
        // 主题：内置值或 custom:<id>（对应一条已保存的自定义主题）
        const storedTheme=localStorage.getItem('app_theme')
        if(this.#isValidTheme(storedTheme)){
            this.#options.app_theme=storedTheme
        }else{
            localStorage.setItem('app_theme',this.#options.app_theme)
        }
        applyTheme(this.#options.app_theme)
    }
    setOption(key,value){
        let values=this.#settingValues[key]
        if(typeof value==='number')value=value.toString()
        if(values && values.includes(value)){
            localStorage.setItem(key,value)
            this.#options[key]=value
        }
    }
    /**
     * 写入自由文本设置项（代理地址、密钥等）
     * 空字符串表示清除该项
     */
    setText(key,value){
        if(!this.#textKeys.includes(key))return
        const text=String(value??'').trim().slice(0,MAX_TEXT_LENGTH)
        this.#options[key]=text
        if(text){
            localStorage.setItem(key,text)
        }else{
            localStorage.removeItem(key)
        }
    }
    #isValidTheme(theme){
        if(THEME_VALUES.includes(theme))return true
        return isCustomTheme(theme) && !!findCustomTheme(theme.slice(7))
    }
    setTheme(theme){
        if(!this.#isValidTheme(theme))return
        localStorage.setItem('app_theme',theme)
        this.#options.app_theme=theme
        applyTheme(theme)
    }
    /** 全部已保存的自定义主题 */
    get customThemes(){
        return loadCustomThemes()
    }
    /**
     * 新建或更新一套自定义主题，保存后立即应用
     * @param {{id?:string, name:string, colors:object}} data
     */
    saveCustomTheme(data){
        const list=loadCustomThemes()
        const name=normalizeCustomName(data?.name)
        const colors={...data?.colors}
        const index=data?.id?list.findIndex((item)=>item.id===data.id):-1
        let saved
        if(index>=0){
            saved={...list[index],name,colors}
            list[index]=saved
        }else{
            saved={id:newCustomThemeId(),name,colors}
            list.push(saved)
        }
        saveCustomThemes(list)
        this.setTheme(`custom:${saved.id}`)
        return saved
    }
    deleteCustomTheme(id){
        saveCustomThemes(loadCustomThemes().filter((item)=>item.id!==id))
        if(this.#options.app_theme===`custom:${id}`){
            this.setTheme('pink')
        }
    }
    get using_imgserver_index(){
        return this.#options.using_imgserver_index
    }
    get app_theme(){
        return this.#options.app_theme
    }
    get img_load_mode(){
        return this.#options.img_load_mode
    }
    get root_margin(){
        return this.#options.root_margin
    }
    get reader_image_width(){
        return this.#options.reader_image_width
    }
    get reader_is_horizontal(){
        return this.#options.reader_is_horizontal
    }
    get auto_fullscreen_reader(){
        return this.#options.auto_fullscreen_reader
    }
    get api_proxy_enabled(){
        return this.#options.api_proxy_enabled
    }
    get api_proxy_url(){
        return this.#options.api_proxy_url
    }
    get api_proxy_key(){
        return this.#options.api_proxy_key
    }
    /** 代理开关打开且地址、密钥都填写时才算可用 */
    get api_proxy_ready(){
        return this.#options.api_proxy_enabled==='on'
            && !!this.#options.api_proxy_url
            && !!this.#options.api_proxy_key
    }
}
export const setting=new Setting()
