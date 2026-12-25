import { fireEvent, render, screen } from "@/test/render";
import { beforeEach, expect, it, vi } from "vitest";
import { AllocationList } from "./allocation-list";

const privacy = vi.hoisted(() => ({ isBalanceHidden: false }));
vi.mock("@/hooks/use-balance-privacy", () => ({ useBalancePrivacy: () => privacy }));

const items = (values: number[]) =>
  values.map((value, index) => ({ id: `${index}`, name: `Item ${index}`, value, currency: "USD" }));

beforeEach(() => {
  privacy.isBalanceHidden = false;
});

it("shows each share of the total", () => {
  render(<AllocationList items={items([600, 400])} />);
  expect(screen.getByText("60.0%")).toBeInTheDocument();
  expect(screen.getByText("40.0%")).toBeInTheDocument();
  expect(screen.queryByRole("button")).toBeNull();
});

it("folds the rows after the fifth into one that opens them", () => {
  render(<AllocationList items={items([40, 20, 10, 10, 10, 5, 5])} />);
  expect(screen.getAllByRole("listitem")).toHaveLength(6);
  const rest = screen.getByRole("button", { name: /^Other 2 items/ });
  expect(rest).toHaveTextContent("10.0%");
  fireEvent.click(rest);
  expect(screen.getByText("Item 6")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Show less" }));
  expect(screen.queryByText("Item 6")).toBeNull();
});

it("shows six rows as they are", () => {
  render(<AllocationList items={items([6, 5, 4, 3, 2, 1])} />);
  expect(screen.getByText("Item 5")).toBeInTheDocument();
  expect(screen.queryByRole("button")).toBeNull();
});

it("selects a row without triggering the card behind it", () => {
  const onSelect = vi.fn();
  const onCard = vi.fn();
  render(
    <div onClick={onCard}>
      <AllocationList items={[{ ...items([1])[0], onSelect }]} />
    </div>,
  );
  fireEvent.click(screen.getByRole("button", { name: /^Item 0/ }));
  expect(onSelect).toHaveBeenCalledOnce();
  expect(onCard).not.toHaveBeenCalled();
});

it("hides amounts when balances are hidden", () => {
  privacy.isBalanceHidden = true;
  render(<AllocationList items={items([600])} />);
  expect(screen.getByText("••••")).toBeInTheDocument();
  expect(screen.queryByText(/600/)).toBeNull();
});
