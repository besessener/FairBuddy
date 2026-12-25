"""Decimals of every supported currency (ISO 4217) and conversion."""

_CODES = {
    0: "BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX VND VUV XAF XOF XPF",
    3: "BHD IQD JOD KWD LYD OMR TND",
    2: (
        "AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CNY COP CRC "
        "CVE CZK DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GTQ GYD HKD HNL HTG HUF IDR ILS INR IRR JMD "
        "KES KGS KHR KYD KZT LAK LBP LKR LRD LSL MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO "
        "NOK NPR NZD PAB PEN PGK PHP PKR PLN QAR RON RSD RUB SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP "
        "SZL THB TJS TMT TOP TRY TTD TWD TZS UAH USD UYU UZS VES WST XCD XCG YER ZAR ZMW ZWG"
    ),
}
EXPONENTS = {code: exponent for exponent, codes in _CODES.items() for code in codes.split()}


def convert(amount: int, rate: str, exp_from: int, exp_to: int) -> int:
    """Convert and round half up. The rate is a decimal string: main currency for one unit of the other one."""
    whole, _, fraction = rate.partition(".")
    num = amount * int(whole + fraction) * 10**exp_to
    den = 10 ** (exp_from + len(fraction))
    return (2 * num + den) // (2 * den)
