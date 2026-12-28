import "../../nokogiri/test/support/setup-extension.js";
import { describe, expect, it } from "vitest";
import type { SafeBuffer } from "@blazetrails/activesupport";
import { isHtmlSafe, urlEncode } from "@blazetrails/activesupport";
import { Base } from "@blazetrails/actionview/base";
import { raw } from "@blazetrails/actionview/helpers/output-safety-helper";
import { sanitize as _sanitize } from "@blazetrails/actionview/helpers/sanitize-helper";
import { truncate } from "@blazetrails/actionview/helpers/text-helper";
import { assertDomEqual } from "@blazetrails/actionview/rails-dom-testing/assertions/dom-assertions";
import "../lib/helpers.js";

interface AutolinkView {
  autoLink(text: string | null, ...args: unknown[]): SafeBuffer | string;
  autoLinkEmailAddresses(text: string): SafeBuffer | string;
}

const view = new (Base.withEmptyTemplateCache())(null, {}, null) as unknown as AutolinkView;
const sanitize = (html: string | null): string | null =>
  html == null ? null : String(_sanitize.call(view, html));
const autoLink = (text: string | null, ...args: unknown[]): string | SafeBuffer =>
  view.autoLink(text, ...args);
const autoLinkEmailAddresses = (text: string): string | SafeBuffer =>
  view.autoLinkEmailAddresses(text);

function generateResult(linkText: string, href: string | null = null): string {
  const text = sanitize(linkText)!;
  href = sanitize(href) ?? text;
  return `<a href="${href}">${text}</a>`.replaceAll("&#39;", "'");
}

describe("TestRailsAutolink", () => {
  it("auto link within tags", () => {
    const linkRaw = "http://www.rubyonrails.org/images/rails.png";
    const linkResult = `<img src="${linkRaw}">`;
    expect(String(autoLink(linkResult))).toEqual(linkResult);
  });

  it("auto link with brackets", () => {
    const link1Raw = "http://en.wikipedia.org/wiki/Sprite_(computer_graphics)";
    const link1Result = generateResult(link1Raw);
    expect(String(autoLink(link1Raw))).toEqual(link1Result);
    expect(String(autoLink(`(link: ${link1Raw})`))).toEqual(`(link: ${link1Result})`);

    const link2Raw = "http://en.wikipedia.org/wiki/Sprite_[computer_graphics]";
    const link2Result = generateResult(link2Raw);
    expect(String(autoLink(link2Raw))).toEqual(link2Result);
    expect(String(autoLink(`[link: ${link2Raw}]`))).toEqual(`[link: ${link2Result}]`);

    const link3Raw = "http://en.wikipedia.org/wiki/Sprite_{computer_graphics}";
    const link3Result = generateResult(link3Raw);
    expect(String(autoLink(link3Raw))).toEqual(link3Result);
    expect(String(autoLink(`{link: ${link3Raw}}`))).toEqual(`{link: ${link3Result}}`);

    const link4Raw = "http://en.wikipedia.org/wiki/Sprite_{computer_graphics}";
    const link4Result = generateResult(link4Raw);
    expect(String(autoLink(link4Raw))).toEqual(link4Result);
    expect(String(autoLink(`&lt;link: ${link4Raw}&gt;`))).toEqual(`&lt;link: ${link4Result}&gt;`);
  });

  it("auto link with options hash", () => {
    assertDomEqual(
      'Welcome to my new blog at <a href="http://www.myblog.com/" class="menu" target="_blank">http://www.myblog.com/</a>. Please e-mail me at <a href="mailto:me@email.com" class="menu" target="_blank">me@email.com</a>.',
      autoLink(
        "Welcome to my new blog at http://www.myblog.com/. Please e-mail me at me@email.com.",
        { link: "all", html: { class: "menu", target: "_blank" } },
      ),
    );
  });

  it("auto link with multiple trailing punctuations", () => {
    const url = "http://youtube.com";
    const urlResult = generateResult(url);
    expect(String(autoLink(url))).toEqual(urlResult);
    expect(String(autoLink(`(link: ${url}).`))).toEqual(`(link: ${urlResult}).`);
  });

  it("auto link with block", () => {
    const url = "http://api.rubyonrails.com/Foo.html";
    const email = "fantabulous@shiznadel.ic";

    expect(
      String(
        autoLink(`<p>${url}<br>${email}<br></p>`, (_url: string) => truncate(_url, { length: 10 })),
      ),
    ).toEqual(
      `<p><a href="${url}">${url.slice(0, 7)}...</a><br><a href="mailto:${email}">${email.slice(0, 7)}...</a><br></p>`,
    );
  });

  it("auto link with block with html", () => {
    const pic = "http://example.com/pic.png";
    const url = "http://example.com/album?a&b=c";

    expect(
      String(
        autoLink(`My pic: ${pic} -- full album here ${url}`, (link: string) => {
          if (/\.(jpg|gif|png|bmp|tif)$/im.test(link)) {
            return raw(`<img src="${link}" width="160px">`);
          } else {
            return link;
          }
        }),
      ),
    ).toEqual(
      `My pic: <a href="${pic}"><img src="${pic}" width="160px"></a> -- full album here ${generateResult(url)}`,
    );
  });

  it("auto link should sanitize input when sanitize option is not false", () => {
    const linkRaw = "http://www.rubyonrails.com?id=1&num=2";
    const maliciousScript = '<script>alert("malicious!")</script>';
    expect(String(autoLink(`${linkRaw}${maliciousScript}`))).toEqual(
      '<a href="http://www.rubyonrails.com?id=1&amp;num=2alert">http://www.rubyonrails.com?id=1&amp;num=2alert</a>("malicious!")',
    );
    expect(isHtmlSafe(autoLink(`${linkRaw}${maliciousScript}`))).toBeTruthy();
  });

  it("auto link should sanitize input with sanitize options", () => {
    const linkRaw = "http://www.rubyonrails.com?id=1&num=2";
    const maliciousScript = '<script>alert("malicious!")</script>';
    const textWithAttributes =
      '<a href="http://ruby-lang-org" target="_blank" data-malicious="inject">Ruby</a>';

    const textResult =
      '<a class="big" href="http://www.rubyonrails.com?id=1&amp;num=2alert">http://www.rubyonrails.com?id=1&amp;num=2alert</a>("malicious!")<a href="http://ruby-lang-org" target="_blank">Ruby</a>';
    expect(
      String(
        autoLink(`${linkRaw}${maliciousScript}${textWithAttributes}`, {
          sanitizeOptions: { attributes: ["target", "href"] },
          html: { class: "big" },
        }),
      ),
    ).toEqual(textResult);

    expect(
      isHtmlSafe(
        autoLink(`${linkRaw}${maliciousScript}${textWithAttributes}`, {
          sanitizeOptions: { attributes: ["target", "href"] },
          html: { class: "big" },
        }),
      ),
    ).toBeTruthy();
  });

  it("auto link should not sanitize input when sanitize option is false", () => {
    const linkRaw = "http://www.rubyonrails.com?id=1&num=2";
    const maliciousScript = '<script>alert("malicious!")</script>';

    expect(String(autoLink(`${linkRaw}${maliciousScript}`, { sanitize: false }))).toEqual(
      '<a href="http://www.rubyonrails.com?id=1&num=2">http://www.rubyonrails.com?id=1&num=2</a><script>alert("malicious!")</script>',
    );
    expect(!isHtmlSafe(autoLink(`${linkRaw}${maliciousScript}`, { sanitize: false }))).toBeTruthy();
  });

  it("auto link other protocols", () => {
    const ftpRaw = "ftp://example.com/file.txt";
    expect(String(autoLink(`Download ${ftpRaw}`))).toEqual(`Download ${generateResult(ftpRaw)}`);

    const fileScheme = "file:///home/username/RomeoAndJuliet.pdf";
    expect(String(autoLink(fileScheme))).toEqual(generateResult(fileScheme));
  });

  it("auto link already linked", () => {
    const linked1 = generateResult("Ruby On Rails", "http://www.rubyonrails.com");
    const linked2 = `'<a href="http://www.example.com">www.example.com</a>'`;
    const linked3 = `'<a href="http://www.example.com" rel="nofollow">www.example.com</a>'`;
    const linked4 = `'<a href="http://www.example.com"><b>www.example.com</b></a>'`;
    const linked5 = `'<a href="#close">close</a> <a href="http://www.example.com"><b>www.example.com</b></a>'`;
    const linked6 = `'<a href="#close">close</a> <a href="http://www.example.com" target="_blank" data-ruby="ror"><b>www.example.com</b></a>'`;
    expect(String(autoLink(linked1))).toEqual(linked1);
    expect(String(autoLink(linked2))).toEqual(linked2);
    expect(String(autoLink(linked3, { sanitize: false }))).toEqual(linked3);
    expect(String(autoLink(linked4))).toEqual(linked4);
    expect(String(autoLink(linked5))).toEqual(linked5);
    expect(
      String(
        autoLink(linked6, { sanitizeOptions: { attributes: ["href", "target", "data-ruby"] } }),
      ),
    ).toEqual(linked6);

    const linkedEmail = '<a href="mailto:david@loudthinking.com">Mail me</a>';
    expect(String(autoLink(linkedEmail))).toEqual(linkedEmail);
  });

  it("auto link with malicious attr", () => {
    const url1 = "http://api.rubyonrails.com/Foo.html";
    const malicious = '"onmousemove="prompt()';
    const combination = `${url1}${malicious}`;

    expect(String(autoLink(`<p>${combination}</p>`))).toEqual(
      `<p><a href="${url1}">${url1}</a>${malicious}</p>`,
    );
  });

  it("auto link at eol", () => {
    const url1 = "http://api.rubyonrails.com/Foo.html";
    const url2 = "http://www.ruby-doc.org/core/Bar.html";

    expect(String(autoLink(`<p>${url1}<br>${url2}<br></p>`))).toEqual(
      `<p><a href="${url1}">${url1}</a><br><a href="${url2}">${url2}</a><br></p>`,
    );
  });

  it("auto link should be html safe", () => {
    const emailRaw = "santiago@wyeworks.com";
    const linkRaw = "http://www.rubyonrails.org";
    const maliciousScript = '<script>alert("malicious!")</script>';

    expect(isHtmlSafe(autoLink(null)), "should be html safe").toBeTruthy();
    expect(isHtmlSafe(autoLink("")), "should be html safe").toBeTruthy();
    expect(
      isHtmlSafe(autoLink(`${linkRaw} ${linkRaw} ${linkRaw}`)),
      "should be html safe",
    ).toBeTruthy();
    expect(isHtmlSafe(autoLink(`hello ${emailRaw}`)), "should be html safe").toBeTruthy();
    expect(
      isHtmlSafe(autoLink(`hello ${emailRaw} ${maliciousScript}`)),
      "should be html safe",
    ).toBeTruthy();
  });

  it("auto link should not be html safe when sanitize option false", () => {
    const emailRaw = "santiago@wyeworks.com";
    const linkRaw = "http://www.rubyonrails.org";

    expect(
      !isHtmlSafe(autoLink("hello", { sanitize: false })),
      "should not be html safe",
    ).toBeTruthy();
    expect(
      !isHtmlSafe(autoLink(`${linkRaw} ${linkRaw} ${linkRaw}`, { sanitize: false })),
      "should not be html safe",
    ).toBeTruthy();
    expect(
      !isHtmlSafe(autoLink(`hello ${emailRaw}`, { sanitize: false })),
      "should not be html safe",
    ).toBeTruthy();
  });

  it("auto link email address", () => {
    const emailRaw = "aaron@tenderlovemaking.com";
    const emailResult = `<a href="mailto:${emailRaw}">${emailRaw}</a>`;
    expect(
      !isHtmlSafe(autoLinkEmailAddresses(emailResult)),
      "should not be html safe",
    ).toBeTruthy();
  });

  it("auto link email addres with especial chars", () => {
    const emailRaw = "andre$la*+r-a.o'rea=l~ly@tenderlovemaking.com";
    const emailRawEncoded = urlEncode("andre$la*+r-a.o'rea=l~ly@tenderlovemaking.com").replaceAll(
      "%40",
      "@",
    );
    const emailSanitized = "andre$la*+r-a.o&#39;rea=l~ly@tenderlovemaking.com";
    const emailResult = `<a href="mailto:${emailRawEncoded}">${emailSanitized}</a>`;

    expect(String(autoLink(emailRaw))).toEqual(emailResult);
    expect(
      !isHtmlSafe(autoLinkEmailAddresses(emailResult)),
      "should not be html safe",
    ).toBeTruthy();
  });

  it("auto link", () => {
    const emailRaw = "david@loudthinking.com";
    const emailResult = `<a href="mailto:${emailRaw}">${emailRaw}</a>`;
    const linkRaw = "http://www.rubyonrails.com";
    const linkResult = generateResult(linkRaw);
    const linkResultWithOptions = `<a target="_blank" href="${linkRaw}">${linkRaw}</a>`;

    expect(String(autoLink(null))).toEqual("");
    expect(String(autoLink(""))).toEqual("");
    expect(String(autoLink(`${linkRaw} ${linkRaw} ${linkRaw}`))).toEqual(
      `${linkResult} ${linkResult} ${linkResult}`,
    );

    expect(String(autoLink(`hello ${emailRaw}`, "email-addresses"))).toEqual(
      `hello ${emailResult}`,
    );
    expect(String(autoLink(`Go to ${linkRaw}`, "urls"))).toEqual(`Go to ${linkResult}`);
    expect(String(autoLink(`Go to ${linkRaw}`, "email-addresses"))).toEqual(`Go to ${linkRaw}`);
    expect(String(autoLink(`Go to ${linkRaw} and say hello to ${emailRaw}`))).toEqual(
      `Go to ${linkResult} and say hello to ${emailResult}`,
    );
    expect(String(autoLink(`<p>Link ${linkRaw}</p>`))).toEqual(`<p>Link ${linkResult}</p>`);
    expect(String(autoLink(`<p>${linkRaw} Link</p>`))).toEqual(`<p>${linkResult} Link</p>`);
    expect(String(autoLink(`<p>Link ${linkRaw}</p>`, "all", { target: "_blank" }))).toEqual(
      `<p>Link ${linkResultWithOptions}</p>`,
    );
    expect(String(autoLink(`Go to ${linkRaw}.`))).toEqual(`Go to ${linkResult}.`);
    expect(String(autoLink(`<p>Go to ${linkRaw}, then say hello to ${emailRaw}.</p>`))).toEqual(
      `<p>Go to ${linkResult}, then say hello to ${emailResult}.</p>`,
    );
    expect(String(autoLink(`${linkResult} ${linkRaw}`))).toEqual(`${linkResult} ${linkResult}`);

    const email2Raw = "+david@loudthinking.com";
    const email2Result = `<a href="mailto:%2Bdavid@loudthinking.com">${email2Raw}</a>`;
    expect(String(autoLink(email2Raw))).toEqual(email2Result);
    expect(String(autoLink(email2Raw, "all"))).toEqual(email2Result);
    expect(String(autoLink(email2Raw, "email-addresses"))).toEqual(email2Result);

    const link2Raw = "www.rubyonrails.com";
    const link2Result = generateResult(link2Raw, `http://${link2Raw}`);
    expect(String(autoLink(`Go to ${link2Raw}`, "urls"))).toEqual(`Go to ${link2Result}`);
    expect(String(autoLink(`Go to ${link2Raw}`, "email-addresses"))).toEqual(`Go to ${link2Raw}`);
    expect(String(autoLink(`<p>Link ${link2Raw}</p>`))).toEqual(`<p>Link ${link2Result}</p>`);
    expect(String(autoLink(`<p>${link2Raw} Link</p>`))).toEqual(`<p>${link2Result} Link</p>`);
    expect(String(autoLink(`Go to ${link2Raw}.`))).toEqual(`Go to ${link2Result}.`);
    expect(String(autoLink(`<p>Say hello to ${emailRaw}, then go to ${link2Raw}.</p>`))).toEqual(
      `<p>Say hello to ${emailResult}, then go to ${link2Result}.</p>`,
    );

    const link3Raw = "http://manuals.ruby-on-rails.com/read/chapter.need_a-period/103#page281";
    const link3Result = generateResult(link3Raw);
    expect(String(autoLink(`Go to ${link3Raw}`, "urls"))).toEqual(`Go to ${link3Result}`);
    expect(String(autoLink(`Go to ${link3Raw}`, "email-addresses"))).toEqual(`Go to ${link3Raw}`);
    expect(String(autoLink(`<p>Link ${link3Raw}</p>`))).toEqual(`<p>Link ${link3Result}</p>`);
    expect(String(autoLink(`<p>${link3Raw} Link</p>`))).toEqual(`<p>${link3Result} Link</p>`);
    expect(String(autoLink(`Go to ${link3Raw}.`))).toEqual(`Go to ${link3Result}.`);
    expect(
      String(
        autoLink(
          `<p>Go to ${link3Raw}. Seriously, ${link3Raw}? I think I'll say hello to ${emailRaw}. Instead.</p>`,
        ),
      ),
    ).toEqual(
      `<p>Go to ${link3Result}. Seriously, ${link3Result}? I think I'll say hello to ${emailResult}. Instead.</p>`,
    );

    const link4Raw = "http://foo.example.com/controller/action?parm=value&p2=v2#anchor123";
    const link4Result = generateResult(link4Raw);
    expect(String(autoLink(`<p>Link ${link4Raw}</p>`))).toEqual(`<p>Link ${link4Result}</p>`);
    expect(String(autoLink(`<p>${link4Raw} Link</p>`))).toEqual(`<p>${link4Result} Link</p>`);

    const link5Raw = "http://foo.example.com:3000/controller/action";
    const link5Result = generateResult(link5Raw);
    expect(String(autoLink(`<p>${link5Raw} Link</p>`))).toEqual(`<p>${link5Result} Link</p>`);

    const link6Raw = "http://foo.example.com:3000/controller/action+pack";
    const link6Result = generateResult(link6Raw);
    expect(String(autoLink(`<p>${link6Raw} Link</p>`))).toEqual(`<p>${link6Result} Link</p>`);

    const link7Raw = "http://foo.example.com/controller/action?parm=value&p2=v2#anchor-123";
    const link7Result = generateResult(link7Raw);
    expect(String(autoLink(`<p>${link7Raw} Link</p>`))).toEqual(`<p>${link7Result} Link</p>`);

    const link8Raw = "http://foo.example.com:3000/controller/action.html";
    const link8Result = generateResult(link8Raw);
    expect(String(autoLink(`Go to ${link8Raw}`, "urls"))).toEqual(`Go to ${link8Result}`);
    expect(String(autoLink(`Go to ${link8Raw}`, "email-addresses"))).toEqual(`Go to ${link8Raw}`);
    expect(String(autoLink(`<p>Link ${link8Raw}</p>`))).toEqual(`<p>Link ${link8Result}</p>`);
    expect(String(autoLink(`<p>${link8Raw} Link</p>`))).toEqual(`<p>${link8Result} Link</p>`);
    expect(String(autoLink(`Go to ${link8Raw}.`))).toEqual(`Go to ${link8Result}.`);
    expect(
      String(
        autoLink(
          `<p>Go to ${link8Raw}. Seriously, ${link8Raw}? I think I'll say hello to ${emailRaw}. Instead.</p>`,
        ),
      ),
    ).toEqual(
      `<p>Go to ${link8Result}. Seriously, ${link8Result}? I think I'll say hello to ${emailResult}. Instead.</p>`,
    );

    const link9Raw = "http://business.timesonline.co.uk/article/0,,9065-2473189,00.html";
    const link9Result = generateResult(link9Raw);
    expect(String(autoLink(`Go to ${link9Raw}`, "urls"))).toEqual(`Go to ${link9Result}`);
    expect(String(autoLink(`Go to ${link9Raw}`, "email-addresses"))).toEqual(`Go to ${link9Raw}`);
    expect(String(autoLink(`<p>Link ${link9Raw}</p>`))).toEqual(`<p>Link ${link9Result}</p>`);
    expect(String(autoLink(`<p>${link9Raw} Link</p>`))).toEqual(`<p>${link9Result} Link</p>`);
    expect(String(autoLink(`Go to ${link9Raw}.`))).toEqual(`Go to ${link9Result}.`);
    expect(
      String(
        autoLink(
          `<p>Go to ${link9Raw}. Seriously, ${link9Raw}? I think I'll say hello to ${emailRaw}. Instead.</p>`,
        ),
      ),
    ).toEqual(
      `<p>Go to ${link9Result}. Seriously, ${link9Result}? I think I'll say hello to ${emailResult}. Instead.</p>`,
    );

    const link10Raw = "http://www.mail-archive.com/ruby-talk@ruby-lang.org/";
    const link10Result = generateResult(link10Raw);
    expect(String(autoLink(`<p>${link10Raw} Link</p>`))).toEqual(`<p>${link10Result} Link</p>`);

    const link11Raw = "http://asakusa.rubyist.net/";
    const link11Result = generateResult(link11Raw);
    expect(String(autoLink(`浅草.rbの公式サイトはこちら${link11Raw}`))).toEqual(
      `浅草.rbの公式サイトはこちら${link11Result}`,
    );

    const link12Raw = "http://tools.ietf.org/html/rfc3986";
    const link12Result = generateResult(link12Raw);
    expect(String(autoLink(`<p>${link12Raw}\u00A0text-after-nonbreaking-space</p>`))).toEqual(
      `<p>${link12Result}\u00A0text-after-nonbreaking-space</p>`,
    );

    const link13Raw = "HTtP://www.rubyonrails.com";
    expect(String(autoLink(link13Raw))).toEqual(generateResult(link13Raw));
  });

  it("auto link parsing", () => {
    const urls = [
      "http://www.rubyonrails.com",
      "http://www.rubyonrails.com:80",
      "http://www.rubyonrails.com/~minam",
      "https://www.rubyonrails.com/~minam",
      "http://www.rubyonrails.com/~minam/url%20with%20spaces",
      "http://www.rubyonrails.com/foo.cgi?something=here",
      "http://www.rubyonrails.com/foo.cgi?something=here&and=here",
      "http://www.rubyonrails.com/contact;new",
      "http://www.rubyonrails.com/contact;new%20with%20spaces",
      "http://www.rubyonrails.com/contact;new?with=query&string=params",
      "http://www.rubyonrails.com/~minam/contact;new?with=query&string=params",
      "http://en.wikipedia.org/wiki/Wikipedia:Today%27s_featured_picture_%28animation%29/January_20%2C_2007",
      "http://www.mail-archive.com/rails@lists.rubyonrails.org/",
      "http://www.amazon.com/Testing-Equal-Sign-In-Path/ref=pd_bbs_sr_1?ie=UTF8&s=books&qid=1198861734&sr=8-1",
      "http://en.wikipedia.org/wiki/Texas_hold'em",
      "https://www.google.com/doku.php?id=gps:resource:scs:start",
      "http://connect.oraclecorp.com/search?search[q]=green+france&search[type]=Group",
      "http://of.openfoundry.org/projects/492/download#4th.Release.3",
      "http://maps.google.co.uk/maps?f=q&q=the+london+eye&ie=UTF8&ll=51.503373,-0.11939&spn=0.007052,0.012767&z=16&iwloc=A",
      "http://около.кола/колокола",
      "https://123domain.com",
      "https://123.com",
      "https://123.domain.com",
      "https://www.123.domain.com",
    ];

    for (const url of urls) {
      expect(String(autoLink(url))).toEqual(generateResult(url));
    }
  });

  it("autolink with trailing equals on link", () => {
    const url = "http://www.rubyonrails.com/foo.cgi?trailing_equals=";
    expect(String(autoLink(url))).toEqual(generateResult(url));
  });

  it("autolink with trailing amp on link", () => {
    const url = "http://www.rubyonrails.com/foo.cgi?trailing_ampersand=value&";
    expect(String(autoLink(url))).toEqual(generateResult(url));
  });

  it("autolink with trailing colon on link", () => {
    const url = "http://www.rubyonrails.com/foo.cgi?trailing_colon=value:";
    const expectedUrl = "http://www.rubyonrails.com/foo.cgi?trailing_colon=value";

    expect(String(autoLink(url))).toEqual(`${generateResult(expectedUrl)}:`);
  });

  it("autolink with trailing hyphen on link", () => {
    const url = "http://www.rubyonrails.com/foo.cgi?trailing_hyphen=value-";
    expect(String(autoLink(url))).toEqual(generateResult(url));
  });

  it("autolink with trailing forward slash on link", () => {
    const url = "http://www.rubyonrails.com/foo.cgi?trailing_forward_slash=value/";
    expect(String(autoLink(url))).toEqual(generateResult(url));
  });

  it("autolink with trailing number on link", () => {
    const url = "http://www.rubyonrails.com/foo.cgi?trailing_number=value3";
    expect(String(autoLink(url))).toEqual(generateResult(url));
  });

  it("auto link does not timeout when parsing odd email input", () => {
    const inputs = [
      "foo@...................................",
      "foo@........................................",
      "foo@.............................................",
      `${"foo".repeat(20000)}@`,
    ];

    for (const input of inputs) {
      const start = performance.now();
      const linked = String(autoLink(input));
      if (performance.now() - start > 200) throw new Error("execution expired");
      expect(linked).toEqual(input);
    }
  });

  it("auto link with www in non url string", () => {
    expect(String(autoLink("awww."))).toEqual("awww.");
  });
});
