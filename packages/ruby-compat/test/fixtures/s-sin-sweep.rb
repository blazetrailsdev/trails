# The checksum s-sin.trails.test.ts asserts for its seeded 100k sweep:
# MRI Math.sin / Math.cos over the same generator. Re-run after a Ruby or glibc
# bump (MRI 3.3.11, glibc 2.39, x86_64 with FMA printed e59d5eaf47dfd88a).
M = 2**64
s = 2026; sum = 0
100_000.times do
  s = (s * 6364136223846793005 + 1442695040888963407) % M
  bits = ((s >> 63) << 63) | ((993 + (s >> 52) % 1053) << 52) | (s & (2**52 - 1))
  x = [bits].pack("Q>").unpack1("G")
  [Math.sin(x), Math.cos(x)].each { |v| sum = (sum * 31 + [v].pack("G").unpack1("Q>")) % M }
end
puts sum.to_s(16)
