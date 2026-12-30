class Hex < ApplicationRecord
	after_create :add_order, :find_country_code

	validates :order, uniqueness: true

	private

		def add_order

			if self.order == 0

				order_for_hex = 1

				Hex.count.times.each do |index|
					if not Hex.exists?(order: index + 1)
						order_for_hex = index + 1
						break
					end
				end
				self.update(order: order_for_hex)
			end
		end

		def find_country_code
			require 'ipaddr'
			require 'net/http'
			require 'json'

			return if self.ip_address.blank?

			if local_ip?(self.ip_address)
				self.update(country_code: "GB")
				return
			end

			access_key = Rails.application.credentials.dig(:ipapi, :access_key)
			return if access_key.blank?

			url = "http://api.ipapi.com/#{self.ip_address}?access_key=#{access_key}"
			uri = URI(url)

			response = Net::HTTP.get(uri)
			data = JSON.parse(response)

			self.update(country_code: data['country_code'])
		end

		def local_ip?(ip)
			parsed = IPAddr.new(ip)
			parsed.loopback? || parsed.private?
		rescue IPAddr::InvalidAddressError
			false
		end
end
