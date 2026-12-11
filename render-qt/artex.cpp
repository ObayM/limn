#include "artex.h"

#include <QHash>
#include <QRegularExpression>
#include <QSet>
#include <algorithm>

namespace limn {

namespace {

const QChar joiner(0x200D);
const QChar fatha(0x064E);
const QChar rightToLeftIsolate(0x2067);
const QChar popIsolate(0x2069);

const QHash<QChar, QString> &letters()
{
    static const QHash<QChar, QString> map = {
        {u'x', QStringLiteral("س")}, {u'y', QStringLiteral("ص")}, {u'z', QStringLiteral("ع")}, {u't', QStringLiteral("ن")},
        {u'u', QStringLiteral("ع")}, {u'f', QStringLiteral("د")}, {u'g', QStringLiteral("ر")}, {u'h', QStringLiteral("هـ")},
        {u'k', QStringLiteral("ك")}, {u'a', QStringLiteral("أ")}, {u'b', QStringLiteral("ب")}, {u'c', QStringLiteral("جـ")},
        {u'd', QStringLiteral("ء")}, {u'e', QStringLiteral("هـ")}, {u'l', QStringLiteral("ل")}, {u'm', QStringLiteral("م")},
        {u'n', QStringLiteral("ن")}, {u'r', QStringLiteral("نق")}, {u'A', QStringLiteral("أ")}, {u'B', QStringLiteral("ب")},
        {u'C', QStringLiteral("جـ")}, {u'D', QStringLiteral("ء")}, {u'E', QStringLiteral("هـ")}, {u'F', QStringLiteral("ق")},
        {u'H', QStringLiteral("ح")}, {u'K', QStringLiteral("ك")}, {u'L', QStringLiteral("ل")}, {u'M', QStringLiteral("م")},
        {u'N', QStringLiteral("ن")}, {u'O', QStringLiteral("و")}, {u'R', QStringLiteral("ر")}, {u'V', QStringLiteral("ح")},
        {u'i', QStringLiteral("ت")},
    };
    return map;
}

const QHash<QChar, QString> &countingLetters()
{
    static const QHash<QChar, QString> map = {
        {u'C', QStringLiteral("ق")}, {u'P', QStringLiteral("ل")}, {u'T', QStringLiteral("ح")}, {u'r', QStringLiteral("ر")},
    };
    return map;
}

const QHash<QString, QString> &operators()
{
    static const QHash<QString, QString> map = {
        {QStringLiteral("sin"), QStringLiteral("جا")}, {QStringLiteral("cos"), QStringLiteral("جتا")},
        {QStringLiteral("tan"), QStringLiteral("ظا")}, {QStringLiteral("cot"), QStringLiteral("ظتا")},
        {QStringLiteral("sec"), QStringLiteral("قا")}, {QStringLiteral("csc"), QStringLiteral("قتا")},
        {QStringLiteral("lim"), QStringLiteral("نها")}, {QStringLiteral("log"), QStringLiteral("لو")},
        {QStringLiteral("ln"), QStringLiteral("لوهـ")},
    };
    return map;
}

const QSet<QString> latinOperators = {
    QStringLiteral("exp"), QStringLiteral("arcsin"), QStringLiteral("arccos"), QStringLiteral("arctan"), QStringLiteral("sinh"),
    QStringLiteral("cosh"), QStringLiteral("tanh"), QStringLiteral("coth"), QStringLiteral("deg"), QStringLiteral("dim"),
    QStringLiteral("arg"), QStringLiteral("ker"), QStringLiteral("lg"), QStringLiteral("hom"),
};
const QSet<QString> latinLimitOperators = {
    QStringLiteral("max"), QStringLiteral("min"), QStringLiteral("sup"), QStringLiteral("inf"), QStringLiteral("det"),
    QStringLiteral("gcd"), QStringLiteral("Pr"), QStringLiteral("liminf"), QStringLiteral("limsup"),
};
const QSet<QString> textCommands = {
    QStringLiteral("text"), QStringLiteral("textrm"), QStringLiteral("textbf"), QStringLiteral("textit"),
    QStringLiteral("textsf"), QStringLiteral("texttt"), QStringLiteral("textnormal"), QStringLiteral("textup"), QStringLiteral("mbox"),
};
const QSet<QString> rawArgCommands = {
    QStringLiteral("end"), QStringLiteral("color"), QStringLiteral("textcolor"), QStringLiteral("colorbox"), QStringLiteral("hspace"),
    QStringLiteral("vspace"), QStringLiteral("label"), QStringLiteral("tag"), QStringLiteral("ce"),
};
const QSet<QString> dimensionCommands = {
    QStringLiteral("kern"), QStringLiteral("mkern"), QStringLiteral("hskip"), QStringLiteral("mskip"),
};
const QSet<QString> lineCommands = {
    QStringLiteral("overline"), QStringLiteral("underline"), QStringLiteral("overrightarrow"),
    QStringLiteral("overleftarrow"), QStringLiteral("overleftrightarrow"),
};

bool isLatin(QChar c)
{
    return (c >= u'a' && c <= u'z') || (c >= u'A' && c <= u'Z');
}

bool isArabic(QChar c)
{
    return c.script() == QChar::Script_Arabic;
}

QString joinedLetters(const QString &text)
{
    QString out;
    for (qsizetype i = 0; i < text.size(); i++) {
        if (i > 0 && isLatin(text[i - 1]) && isLatin(text[i]))
            out += joiner;
        out += text[i];
    }
    return out;
}

QString joinedText(const QString &text)
{
    static const QRegularExpression markup(QStringLiteral(R"([\\${}^_])"));
    if (std::any_of(text.begin(), text.end(), isArabic) || text.contains(markup))
        return joinedLetters(text);
    QString out;
    for (QChar c : text) {
        if (!out.isEmpty())
            out += joiner;
        out += c == u' ' ? QChar(0x00A0) : c;
    }
    return out;
}

class Mapper {
public:
    explicit Mapper(const QString &tex)
        : s(tex)
    {
        static const QRegularExpression countingMarks(QStringLiteral(R"(\\[dt]?binom|\^\s*(\{[^{}]*\}|\w)\s*[CP]_|(?<![A-Za-z\\])T_\{?r)"));
        static const QRegularExpression indexMarks(QStringLiteral(R"(\\sum|\\prod|_\{?i|\\mathbf\{?i(?![a-z]))"));
        counting = s.contains(countingMarks);
        indexed = s.contains(indexMarks);
    }

    QString run(bool line)
    {
        return group(s.size(), line);
    }

private:
    QString group(qsizetype end, bool line)
    {
        QString out;
        while (i < end) {
            const QChar c = s[i];
            if (c == u'\\') {
                out += command(line);
            } else if (c == u'{') {
                const qsizetype close = matching(i);
                i++;
                out += u'{' + group(close, line) + u'}';
                i = close + 1;
            } else if (isLatin(c)) {
                out += letter(line);
            } else if (c == u',') {
                out += QStringLiteral("\\mathpunct{،}");
                i++;
            } else {
                out += c;
                i++;
            }
        }
        return out;
    }

    QString letter(bool line)
    {
        const QChar c = s[i++];
        if (line && (c == u'x' || c == u'y' || c == u'z')) {
            for (const QString &prime : {QStringLiteral("'"), QStringLiteral("^{\\prime}"), QStringLiteral("^\\prime")}) {
                if (QStringView(s).mid(i).startsWith(prime)) {
                    i += prime.size();
                    return u'{' + letters().value(c) + fatha + u'}';
                }
            }
        }
        const QString found = mapped(c);
        return found.isEmpty() ? QString(c) : u'{' + found + u'}';
    }

    QString mapped(QChar c) const
    {
        if (counting && countingLetters().contains(c))
            return countingLetters().value(c);
        if (c == u'i' && indexed)
            return {};
        return letters().value(c);
    }

    QString command(bool line)
    {
        const qsizetype start = i++;
        if (i >= s.size())
            return QStringLiteral("\\");
        if (!isLatin(s[i]))
            return s.mid(start, ++i - start);
        while (i < s.size() && isLatin(s[i]))
            i++;
        const QString name = s.mid(start + 1, i - start - 1);
        const bool star = i < s.size() && s[i] == u'*';
        if (star)
            i++;
        if (const auto found = operators().constFind(name); found != operators().cend())
            return name == QStringLiteral("lim") ? limitOperator(*found) : QStringLiteral("\\operatorname{%1}").arg(*found);
        if (latinOperators.contains(name))
            return QStringLiteral("\\operatorname{%1}").arg(joinedLetters(name));
        if (latinLimitOperators.contains(name))
            return limitOperator(joinedLetters(name));
        if (name == QStringLiteral("pi"))
            return QStringLiteral("{ط}");
        if (name == QStringLiteral("mathbb"))
            return blackboard(innerArg());
        if (name == QStringLiteral("hat"))
            return hat(innerArg(), line);
        if (name == QStringLiteral("operatorname")) {
            const QString inner = joinedText(innerArg());
            return star ? limitOperator(inner) : QStringLiteral("\\operatorname{%1}").arg(inner);
        }
        if (textCommands.contains(name))
            return QStringLiteral("\\%1{%2}").arg(name, joinedText(innerArg()));
        if (name == QStringLiteral("begin")) {
            const QString environment = rawArg();
            const bool columns = environment.contains(QStringLiteral("array")) || environment.contains(QStringLiteral("tabular"));
            return QStringLiteral("\\begin") + environment + (columns ? rawArg() : QString());
        }
        if (name == QStringLiteral("rule"))
            return QStringLiteral("\\rule") + rawArg() + rawArg();
        if (rawArgCommands.contains(name))
            return u'\\' + name + (star ? QStringLiteral("*") : QString()) + rawArg();
        if (dimensionCommands.contains(name))
            return u'\\' + name + dimension();
        if (lineCommands.contains(name))
            return QStringLiteral("\\%1{%2}").arg(name, Mapper(innerArg()).run(true));
        return s.mid(start, i - start);
    }

    static QString limitOperator(const QString &name)
    {
        return QStringLiteral("\\mathop{\\mathrm{%1}}").arg(name);
    }

    static QString blackboard(const QString &inner)
    {
        static const QHash<QString, QString> map = {
            {QStringLiteral("R"), QStringLiteral("ح")}, {QStringLiteral("Z"), QStringLiteral("ص")}, {QStringLiteral("N"), QStringLiteral("ط")},
        };
        const QString trimmed = inner.trimmed();
        return map.contains(trimmed) ? u'{' + map.value(trimmed) + u'}' : QStringLiteral("\\mathbb{%1}").arg(inner);
    }

    static QString hat(const QString &inner, bool line)
    {
        static const QHash<QChar, QString> unitVectors = {
            {u'i', QStringLiteral("س")}, {u'j', QStringLiteral("ص")}, {u'k', QStringLiteral("ع")},
        };
        const QString trimmed = inner.trimmed();
        if (trimmed.size() == 1 && isLatin(trimmed[0]))
            return QStringLiteral("\\vec{{%1}}").arg(unitVectors.value(trimmed[0], QStringLiteral("ى")));
        return QStringLiteral("\\hat{%1}").arg(Mapper(inner).run(line));
    }

    void skipSpaces()
    {
        while (i < s.size() && s[i].isSpace())
            i++;
    }

    qsizetype matching(qsizetype open) const
    {
        int depth = 0;
        for (qsizetype j = open; j < s.size(); j++) {
            if (s[j] == u'\\') {
                j++;
            } else if (s[j] == u'{') {
                depth++;
            } else if (s[j] == u'}' && --depth == 0) {
                return j;
            }
        }
        return s.size();
    }

    qsizetype argEnd()
    {
        skipSpaces();
        if (i >= s.size())
            return i;
        if (s[i] == u'{')
            return std::min(matching(i) + 1, s.size());
        if (s[i] != u'\\')
            return i + 1;
        qsizetype j = i + 1;
        while (j < s.size() && isLatin(s[j]))
            j++;
        return j == i + 1 ? std::min(j + 1, s.size()) : j;
    }

    QString rawArg()
    {
        const qsizetype start = i;
        i = argEnd();
        return s.mid(start, i - start);
    }

    QString innerArg()
    {
        skipSpaces();
        const bool braced = i < s.size() && s[i] == u'{';
        const QString raw = rawArg();
        return braced ? raw.mid(1, raw.size() - (raw.endsWith(u'}') ? 2 : 1)) : raw;
    }

    QString dimension()
    {
        static const QRegularExpression size(QStringLiteral(R"(^\s*[-+]?[\d.]+\s*[a-z]{2})"));
        const QRegularExpressionMatch match = size.matchView(QStringView(s).mid(i));
        if (!match.hasMatch())
            return rawArg();
        i += match.capturedLength();
        return match.captured();
    }

    const QString s;
    qsizetype i = 0;
    bool counting = false;
    bool indexed = false;
};

QString isolatedNumbers(const QString &text)
{
    static const QRegularExpression number(QStringLiteral(R"([-−]?\d+(?:\.\d+)?)"));
    QString out;
    qsizetype from = 0;
    for (const QRegularExpressionMatch &match : number.globalMatch(text)) {
        out += text.mid(from, match.capturedStart() - from);
        out += rightToLeftIsolate + match.captured().replace(u'-', QChar(0x2212)) + popIsolate;
        from = match.capturedEnd();
    }
    return out + text.mid(from);
}

QString mappedLetters(const QString &text, const QRegularExpression &pattern)
{
    QString out;
    qsizetype from = 0;
    for (const QRegularExpressionMatch &match : pattern.globalMatch(text)) {
        out += text.mid(from, match.capturedStart() - from);
        const QStringView run = match.capturedView();
        const bool word = std::count_if(run.begin(), run.end(), isLatin) > 2
                          && std::any_of(run.begin(), run.end(), [](QChar c) { return isLatin(c) && !letters().contains(c); });
        for (QChar c : run)
            out += word ? QString(c) : letters().value(c, QString(c));
        from = match.capturedEnd();
    }
    return out + text.mid(from);
}

}

QString arabicTex(const QString &tex)
{
    return Mapper(tex).run(false);
}

QString arabicSceneText(const QString &text)
{
    static const QRegularExpression latin(QStringLiteral("[A-Za-z]"));
    static const QRegularExpression digit(QStringLiteral(R"(\d)"));
    static const QRegularExpression mathish(QStringLiteral(R"(^[A-Za-z0-9\s().,+\-−=′'/[\]|°×·\x{0370}-\x{03ff}]+$)"));
    static const QRegularExpression name(QStringLiteral(R"((?<![A-Za-z\d])(?<![A-Za-z]{2}-)(?:[A-Z]+\d*|\d*[A-Za-z]\d*)(?![A-Za-z\d])(?!-[A-Za-z]{2}))"));
    static const QRegularExpression word(QStringLiteral("[A-Za-z]+"));
    if (!text.contains(digit) && !text.contains(latin))
        return text;
    if (std::any_of(text.begin(), text.end(), isArabic)) {
        const QString out = isolatedNumbers(mappedLetters(text, name));
        return out == text ? text : rightToLeftIsolate + out + popIsolate;
    }
    if (!mathish.match(text).hasMatch())
        return text;
    for (const QRegularExpressionMatch &match : word.globalMatch(text)) {
        const QString w = match.captured();
        if (w.size() > 1 && w != w.toUpper())
            return text;
    }
    QString out = mappedLetters(text, word);
    out.replace(u',', QChar(0x060C));
    return rightToLeftIsolate + isolatedNumbers(out) + popIsolate;
}

}
