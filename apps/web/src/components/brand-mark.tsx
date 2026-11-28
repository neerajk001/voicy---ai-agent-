import Image from 'next/image';

export function BrandMark() {
  return (
    <Image
      src="/voicy-mark.svg"
      alt=""
      aria-hidden="true"
      width={36}
      height={36}
      className="shrink-0"
    />
  );
}
